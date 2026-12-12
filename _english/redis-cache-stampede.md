---
redirect_from: /en/blog/redis-cache-stampede/
title: "When a hot key expires in Redis"
description: "How singleflight and Redis leases reduce duplicate database reads in a Go application running on several pods."
---

<details class="contents">
  <summary>Contents</summary>
  <ul>
    <li><a href="#section-1">The short version</a></li>
    <li><a href="#section-2">Why read one product name a thousand times?</a></li>
    <li><a href="#section-4">Sharing one result with singleflight</a></li>
    <li><a href="#section-6">What if A and B reach different pods?</a></li>
    <li><a href="#section-7">Let Redis coordinate the refill</a></li>
    <li><a href="#section-8">Count the reads in Go</a></li>
    <li><a href="#section-13">What can go wrong?</a></li>
    <li><a href="#section-17">What to check on the next graph</a></li>
  </ul>
</details>

At noon, a shop launches a flash sale on headphones. After the initial rush, site traffic levels out. Yet every five minutes the database query count spikes again. The product name lives in Redis for exactly five minutes. Where would you look first?

<h2 id="section-1">The short version</h2>

When a popular key expires, many requests can all see a miss and load the same value. That surge of duplicate work is a *cache stampede*. Start by sharing work inside each Go process. If the remaining reads across pods still cause a queue, test a Redis lease. Count database reads and measure how long customers wait.

<figure><a href="/assets/blog/redis-cache-stampede/01.jpg"><img alt="Requests share work inside each pod before the pods coordinate through Redis" decoding="async" height="576" loading="lazy" src="/assets/blog/redis-cache-stampede/01.jpg" width="1024"/></a></figure>

<h2 id="section-2">Why read one product name a thousand times?</h2>

A cache-aside lookup checks Redis first. On a miss the application loads the name from the database and puts it back into Redis. The gap between the miss and the write is where duplicate work begins.

<h3 id="section-3">A hundred milliseconds with an empty cache</h3>

Customer A arrives just after the key expires. Before the query finishes, B arrives. B also sees a miss and starts the same query. A busy sale squeezes many more customers into that short interval.

<h2 id="section-4">Sharing one result with singleflight</h2>

A shared `singleflight.Group` lets callers with the same key join an in-flight operation. The group needs to live long enough to be shared by the requests. Creating a fresh group in every handler defeats the point.

<figure><a href="/assets/blog/redis-cache-stampede/02.png"><img alt="Request A starts the database read while B joins the work already in progress" decoding="async" height="1102" loading="lazy" src="/assets/blog/redis-cache-stampede/02.png" width="1024"/></a></figure>

<h3 id="section-5">Why check Redis twice?</h3>

Some time passes between the first miss and the start of the shared function. Another request may have refilled the cache by then. A second lookup inside the function avoids a needless database call.

<h2 id="section-6">What if A and B reach different pods?</h2>

Each process has its own group. With two pods the same key can still generate two concurrent reads. Sometimes that is already cheap enough.

<h2 id="section-7">Let Redis coordinate the refill</h2>

The pod that obtains a short lease checks the cache again, loads the missing value and writes it back. Other pods wait briefly with jitter and recheck Redis. Bound the wait and release only the lease you own.

<figure><a href="/assets/blog/redis-cache-stampede/03.png"><img alt="Pod A holds the lease and refills the cache while pod B waits and checks Redis again" decoding="async" height="1591" loading="lazy" src="/assets/blog/redis-cache-stampede/03.png" width="1024"/></a></figure>

<h2 id="section-8">Count the reads in Go</h2>

<h3 id="section-9">Start with the expensive operation</h3>

This example counts how many times the simulated database is asked for a name. The delay creates a window in which the requests overlap.

~~~go
package main
import (
  "context"
  "errors"
  "fmt"
  "log"
  "math/rand/v2"
  "os"
  "sync/atomic"
  "time"
  "github.com/bsm/redislock"
  "github.com/redis/go-redis/v9"
  "golang.org/x/sync/singleflight"
)
const product = "หูฟังรุ่น M"
type Shop struct {
  rdb    *redis.Client
  group  singleflight.Group
  locker *redislock.Client
  reads  *atomic.Int32
  mode   string
}
func (s *Shop) loadAndSet(ctx context.Context, key string) (string, error) {
  s.reads.Add(1)
  select {
  case <-ctx.Done():
    return "", ctx.Err()
  case <-time.After(100 * time.Millisecond):
  }
  if err := s.rdb.Set(ctx, key, product, 5*time.Minute).Err(); err != nil {
    log.Printf("cache SET failed: %v", err)
  }
  return product, nil
}
~~~

<h3 id="section-10">Decide who gets to do the work</h3>

Treat `redis.Nil` as a miss and handle other errors separately. With `DoChan`, each caller can stop waiting independently. The shared operation gets its own one-second deadline.

~~~go
func (s *Shop) Get(ctx context.Context, key string) (string, error) {
  name, err := s.rdb.Get(ctx, key).Result()
  if !errors.Is(err, redis.Nil) {
    return name, err
  }
  if s.mode == "plain" {
    return s.loadAndSet(ctx, key)
  }
  ch := s.group.DoChan(key, func() (any, error) {
    work, cancel := context.WithTimeout(context.WithoutCancel(ctx), time.Second)
    defer cancel()
    if s.mode == "lease" {
      return s.withLease(work, key)
    }
    return s.refill(work, key)
  })
  select {
  case <-ctx.Done():
    return "", ctx.Err()
  case result := <-ch:
    if result.Err != nil {
      return "", result.Err
    }
    return result.Val.(string), nil
  }
}
func (s *Shop) refill(ctx context.Context, key string) (string, error) {
  name, err := s.rdb.Get(ctx, key).Result()
  if !errors.Is(err, redis.Nil) {
    return name, err
  }
  return s.loadAndSet(ctx, key)
}
~~~

<h3 id="section-11">Coordinate with the other pod</h3>

The example uses a three-second lease. A pod that misses out waits between 20 and 40 milliseconds before checking Redis again.

~~~go
func (s *Shop) withLease(ctx context.Context, key string) (string, error) {
  for {
    lock, err := s.locker.Obtain(ctx, "lease:"+key, 3*time.Second, nil)
    if err == nil {
      defer release(lock)
      return s.refill(ctx, key)
    }
    if !errors.Is(err, redislock.ErrNotObtained) {
      return "", err
    }
    delay := time.Duration(20+rand.IntN(21)) * time.Millisecond
    select {
    case <-ctx.Done():
      return "", ctx.Err()
    case <-time.After(delay):
    }
    name, err := s.rdb.Get(ctx, key).Result()
    if !errors.Is(err, redis.Nil) {
      return name, err
    }
  }
}
func release(lock *redislock.Lock) {
  ctx, cancel := context.WithTimeout(context.Background(), 200*time.Millisecond)
  defer cancel()
  if err := lock.Release(ctx); err != nil {
    log.Printf("lease release failed: %v", err)
  }
}
~~~

<h3 id="section-12">Release six requests at once</h3>

~~~go
func run(rdb *redis.Client, mode string) {
  var reads atomic.Int32
  var pods [2]Shop
  for i := range pods {
    pods[i] = Shop{
      rdb: rdb, locker: redislock.New(rdb),
      reads: &reads, mode: mode,
    }
  }
  key := fmt.Sprintf("demo:%d:product:42:name", rand.Uint64())
  start := make(chan struct{})
  done := make(chan error, 6)
  for i := range 6 {
    go func() {
      <-start
      ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
      defer cancel()
      name, err := pods[i%len(pods)].Get(ctx, key)
      if err == nil && name != product {
        err = fmt.Errorf("unexpected name: %q", name)
      }
      done <- err
    }()
  }
  close(start)
  for range 6 {
    if err := <-done; err != nil {
      log.Fatal(err)
    }
  }
  fmt.Printf("%s: DB reads = %d\n", mode, reads.Load())
}
func main() {
  addr := os.Getenv("REDIS_ADDR")
  if addr == "" {
    log.Fatal("set REDIS_ADDR to a test Redis instance")
  }
  rdb := redis.NewClient(&redis.Options{
    Addr: addr, ContextTimeoutEnabled: true,
  })
  defer rdb.Close()
  for _, mode := range []string{"plain", "local", "lease"} {
    run(rdb, mode)
  }
}
~~~

Start a local Redis instance for the experiment and run the example in a separate terminal.

~~~shell
redis-server --bind 127.0.0.1 --port 16379 --save '' --appendonly no
~~~

~~~shell
go mod init example.com/hotkey
go get github.com/bsm/redislock@v0.10.0
go get github.com/redis/go-redis/v9@v9.21.0
go get golang.org/x/sync@v0.25.0
REDIS_ADDR=127.0.0.1:16379 go run .
~~~

Here is one run with six requests spread over two simulated pods.

~~~text
plain: DB reads = 6
local: DB reads = 2
lease: DB reads = 1
~~~

Local sharing cut six reads to two. Coordinating the pods cut that to one. The exact result depends on the timing of overlapping requests.

<h2 id="section-13">What can go wrong?</h2>

<h3 id="section-14">A three-second lease and a four-second pause</h3>

Another pod can acquire the expired lease and write a newer value while the old holder is paused. Checking ownership on release protects the new lease. It cannot by itself prevent an older write from arriving late.

<h3 id="section-15">A caller leaves or the lease holder disappears</h3>

Let one caller cancel without cancelling work that others still need. Also bound the shared operation. If the lease holder disappears, a waiting request can hit its deadline before the lease expires. Choose those timings from your latency budget and observed refill times.

<h3 id="section-16">Redis slows down or fails</h3>

Sending every failed request to the database can overwhelm it. A product name may tolerate a short-lived local copy. Decide separately how fresh each kind of value needs to be and how much fallback traffic the database can absorb.

<h2 id="section-17">What to check on the next graph</h2>

Zoom in around expiry. Compare the number of database reads, request latency, lease wait time, failed refills and timeouts. If local sharing already fixes the queue, an extra round trip through Redis may buy very little.

A constantly busy key that still has a high hit rate suggests looking at client-side caching. Repeated lookups for absent records suggest negative caching. First ask whether a thousand customers want a thousand different things or the name of one pair of headphones.

**Further reading**

- [Cache-aside pattern](https://learn.microsoft.com/en-us/azure/architecture/patterns/cache-aside)
- [Go singleflight](https://pkg.go.dev/golang.org/x/sync/singleflight)
- [Handling Redis misses and errors](https://redis.io/docs/latest/develop/clients/go/error-handling/)
- [Go context.WithoutCancel](https://pkg.go.dev/context#WithoutCancel)
- [The redislock package used in the example](https://pkg.go.dev/github.com/bsm/redislock@v0.10.0)
- [Lease release script](https://github.com/bsm/redislock/blob/v0.10.0/release.lua)
- [Redis distributed locks](https://redis.io/docs/latest/develop/clients/patterns/distributed-locks/)
- [Client-side caching](https://redis.io/docs/latest/develop/clients/client-side-caching/)
- [Negative caching and other caching strategies](https://aws.amazon.com/builders-library/caching-challenges-and-strategies/)
