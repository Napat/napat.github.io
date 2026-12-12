---
redirect_from: /en/blog/go-negative-caching/
title: "Negative caching with base-n encoding in Go"
description: "Cache repeated misses and compare memory usage for compact keys, empty structs and preallocated Go maps."
---

<details class="contents">
  <summary>Contents</summary>
  <ul>
    <li><a href="#section-1">Negative caching</a></li>
    <li><a href="#section-2">A small Go implementation</a></li>
    <li><a href="#section-3">Reducing memory use</a></li>
    <li><a href="#section-4">Product search without a negative cache</a></li>
    <li><a href="#section-5">Product search with a negative cache</a></li>
    <li><a href="#section-6">From six characters to one integer</a></li>
    <li><a href="#section-7">Choosing an encoding</a></li>
    <li><a href="#section-8">Similar-looking hyphens</a></li>
    <li><a href="#section-9">Complete example</a></li>
    <li><a href="#section-10">Output</a></li>
    <li><a href="#section-11">Interpreting the measurements</a></li>
    <li><a href="#section-12">When a cached miss goes stale</a></li>
    <li><a href="#section-13">References</a></li>
  </ul>
</details>

Repeated searches for a missing product can cost as much as successful lookups. What if we remember that a search came up empty? This example goes one step further and asks how much memory that set of searches actually needs.

<figure><a href="/assets/blog/go-negative-caching/01.png"><img alt="A cached miss prevents another lookup for the same absent record" decoding="async" height="1024" loading="lazy" src="/assets/blog/go-negative-caching/01.png" width="1024"/></a><figcaption>A cached miss prevents another lookup for the same absent record</figcaption></figure>

<h2 id="section-1">Negative caching</h2>

On the first miss, record the key. A repeat request can use that result while it remains valid. When the underlying data changes, the cached absence must expire or be invalidated.

<figure><a href="/assets/blog/go-negative-caching/02.svg"><img alt="Lookup sequence for a cached negative result" decoding="async" height="1093" loading="lazy" src="/assets/blog/go-negative-caching/02.svg" width="803"/></a></figure>
~~~plantuml
@startuml
!theme materia
title "Negative Caching Flow"

actor User
participant "Application" as App
participant "Negative Cache" as Cache
database "Database" as DB

group Cache Miss (First search for an item)
    User -> App: Search for Item X
    App -> Cache: Get(X)
    Cache --> App: Not in cache (Miss)
    App -> DB: Query for Item X
    DB --> App: Not found / Out of stock
    App -> Cache: Set(X, NotFound)
    note right of Cache: Store the "not found" result
    App --> User: Item X is out of stock
end

group Cache Hit (Subsequent searches)
    User -> App: Search for Item X
    App -> Cache: Get(X)
    Cache --> App: Found (Negative Entry)
    note right of Cache: Immediately return "not found" from cache
    App --> User: Item X is out of stock
end
@enduml
~~~

<h2 id="section-2">A small Go implementation</h2>

A map is enough to represent a set of known misses. The read/write mutex coordinates access between goroutines.

~~~go
import (
    "sync"
)

type Cache struct {
    mu    sync.RWMutex
    items map[int]struct{}
}

// New cache
func NewCache(cap int) *Cache {
    return &Cache{
        items: make(map[int]struct{}, cap), // Pre-allocate map with capacity
    }
}

// Get negative result cache
func (c *Cache) Get(key int) bool {
    c.mu.RLock()
    defer c.mu.RUnlock()
    _, ok := c.items[key]
    return ok
}

// Set negative result cache
func (c *Cache) Set(key int) {
    c.mu.Lock()
    defer c.mu.Unlock()
    c.items[key] = struct{}{}
}

// Delete negative result cache
func (c *Cache) Delete(key int) {
    c.mu.Lock()
    defer c.mu.Unlock()
    delete(c.items, key)
}

// Clear negative result cache
func (c *Cache) Clear() {
    clear(c.items)
}

// FreeAndWait calls runtime.GC() and debug.FreeOSMemory() to force garbage collection and return memory to the OS.
func (c *Cache) FreeAndWait() {
    runtime.GC()
    debug.FreeOSMemory()
}
~~~

<h2 id="section-3">Reducing memory use</h2>

Store an empty struct when membership is the only information you need. The map still needs space for its keys and internal structures.

~~~go
c.data := make(map[int32]struct{}, N)
...
c.mu.Lock()
c.data[key] = struct{}{}
c.mu.Unlock()

// c.data := make(map[int32]bool, N)
// ...
// c.mu.Lock()
// c.data[key] = true
// c.mu.Unlock()
~~~

If the key has a fixed format and a small alphabet, convert it to an integer. Here the ten digits and the letter A give eleven possible symbols.

~~~go
func convertKeyBase11(s string) int32 {
    var val int32
    for _, ch := range s {
        val = val*11  // 10+1 -> 0–9 and A
        if ch >= '0' && ch <= '9' {
            val += int32(ch - '0')
        } else if ch == 'A' {
            val += 10
        }
    }
    return val
}
~~~

Clearing the map makes room for the next batch. It can retain its allocated storage for reuse.

~~~go
// Go >= 1.21
clear(items)

// before Go 1.21
//for k := range m {
//    delete(m, k)
//}
~~~

If the cache is being retired, dropping the reference lets the garbage collector reclaim the storage once nothing else refers to it. This experiment also measures what the runtime returns to the operating system.

~~~go
import (
  "fmt"
  "runtime"
  "runtime/debug"
)

// FreeMapMemory forces garbage collection and attempts to return memory to the OS.
// This is typically used before graceful shutdown.
func (c *Cache) FreeMapMemory() {
  // Print memory stats BEFORE freeing the cache
  var memBefore runtime.MemStats
  runtime.ReadMemStats(&memBefore)
  fmt.Println("Memory stats BEFORE freeing cache:")
  fmt.Printf("Alloc = %v KB\n", memBefore.Alloc/1024)
  fmt.Printf("TotalAlloc = %v KB\n", memBefore.TotalAlloc/1024)
  fmt.Printf("Sys = %v KB\n", memBefore.Sys/1024)
  fmt.Printf("NumGC = %v\n", memBefore.NumGC)

  // Drop reference to the big map
  c.mu.Lock()
  c.data = nil
  c.mu.Unlock()

  // Encourage GC to run and attempt to return freed memory to OS (best-effort)
  runtime.GC()
  debug.FreeOSMemory()

  // Print memory stats AFTER garbage collection
  var memAfter runtime.MemStats
  runtime.ReadMemStats(&memAfter)
  fmt.Println("Memory stats AFTER freeing cache:")
  fmt.Printf("Alloc = %v KB\n", memAfter.Alloc/1024)
  fmt.Printf("TotalAlloc = %v KB\n", memAfter.TotalAlloc/1024)
  fmt.Printf("Sys = %v KB\n", memAfter.Sys/1024)
  fmt.Printf("NumGC = %v\n", memAfter.NumGC)

  return nil
}
~~~

Preallocating a map trades an initial allocation for less growth while loading entries.

~~~go
const maxComb = 1000000
keysMap := make(map[int32]struct{}, maxComb)
~~~

<h2 id="section-4">Product search without a negative cache</h2>

Imagine several people searching for the same unavailable combination. Each search repeats the slow path.

<figure><a href="/assets/blog/go-negative-caching/03.svg"><img alt="Repeated database reads for the same missing product" decoding="async" height="1091" loading="lazy" src="/assets/blog/go-negative-caching/03.svg" width="756"/></a></figure>
~~~plantuml
@startuml
!theme materia
title "Problem: High Traffic on Sold-Out Item (Without Caching)"

actor "Many Users" as Users
participant "Application" as App
database "Database" as DB

note over DB: Initial State: Lottery number "123456" is already sold out.

group "Thundering Herd of Requests"
    Users -> App: Search for "123456"
    App -> DB: Query("123456")
    DB --> App: Result: Sold Out
    App --> Users: "Number is sold out"

    Users -> App: Search for "123456"
    App -> DB: Query("123456")
    DB --> App: Result: Sold Out
    App --> Users: "Number is sold out"

    Users -> App: Search for "123456"
    App -> DB: Query("123456")
    DB --> App: Result: Sold Out
    App --> Users: "Number is sold out"
end

note over DB: The database is hit for every single request, causing high load.
@enduml
~~~

<h2 id="section-5">Product search with a negative cache</h2>

Store the unsuccessful search the first time. Later lookups can stop at the cache until that entry expires.

<figure><a href="/assets/blog/go-negative-caching/04.svg"><img alt="A repeated miss returns from the negative cache" decoding="async" height="1152" loading="lazy" src="/assets/blog/go-negative-caching/04.svg" width="929"/></a></figure>
~~~plantuml
@startuml
!theme materia
title "Solution: Applying Negative Caching"

actor "User A" as UserA
actor "Many Users" as OtherUsers
participant "Application" as App
participant "Negative Cache" as Cache
database "Database" as DB

note over DB: Initial State: Lottery number "123456" is already sold out.

group "First Request (Cache Miss)"
    UserA -> App: Search for "123456"
    App -> Cache: Get("123456")
    Cache --> App: Miss
    App -> DB: Query("123456")
    DB --> App: Result: Sold Out
    App -> Cache: Set("123456", SoldOut)
    note right of Cache: Store the "Sold Out" status
    App --> UserA: "Number is sold out"
end

group "Subsequent Requests (Cache Hit)"
    OtherUsers -> App: Search for "123456"
    App -> Cache: Get("123456")
    Cache --> App: Hit (Found Negative Entry)
    App --> OtherUsers: "Number is sold out"
end

note over DB: The database is now protected from the thundering herd.
@enduml
~~~

<h2 id="section-6">From six characters to one integer</h2>

Consider six positions, each containing a digit or a wildcard. Eleven possibilities per position give 11⁶ or 1,771,561 combinations. The wildcards in `1-3-56` take the value ten. Multiply each position by its corresponding power of eleven and sum the terms.

<figure><a href="/assets/blog/go-negative-caching/05.png"><img alt="Encoding a six-character search pattern in base eleven" decoding="async" height="31" loading="lazy" src="/assets/blog/go-negative-caching/05.png" width="397"/></a><figcaption>Encoding a six-character search pattern in base eleven</figcaption></figure>
~~~text
[1*11⁵, 10*11⁴, 3*11³, 10*11², 5*11, 6*1]
~~~

~~~text
[161051, 146410, 3993, 1210, 55, 6] → ผลรวม = 312,725
~~~

<h2 id="section-7">Choosing an encoding</h2>

Start with the alphabet, allowed lengths and largest possible value. Check that different valid patterns cannot collapse to the same integer. Leading zeroes need particular care if lengths vary.

<h2 id="section-8">Similar-looking hyphens</h2>

A hyphen-minus, an en dash and an em dash have different Unicode code points. Decide which inputs count as a wildcard and normalize them before encoding.

<h2 id="section-9">Complete example</h2>

~~~go
package main

import (
  "fmt"
  "runtime"
  "runtime/debug"
  "strings"
  "sync"
  "time"
  )

const (
  Base        = 11
  NumDigits   = 6
  MaxCombInt  = 1771561    // 11^6
)

// Cache stores encoded patterns as map[int32]struct{},
// protected by a mutex for concurrent access.
type Cache struct {
  mu       sync.RWMutex
  data     map[int32]struct{}
  capacity int
}

// NewCache preallocates a map with given capacity.
func NewCache(capacity int) *Cache {
  if capacity <= 0 {
    capacity = MaxCombInt
  }
  return &Cache{
    data:     make(map[int32]struct{}, capacity),
    capacity: capacity,
  }
}

// isDashRune returns true for common Unicode dash/minus characters.
// We treat any of these as the wildcard '-'.
func isDashRune(r rune) bool {
  // list of common dash-like runes
  switch r {
  case '-',   // U+002D HYPHEN-MINUS
    '\u2013', // EN DASH
    '\u2014', // EM DASH
    '\u2212', // MINUS SIGN
    '\u2012', // FIGURE DASH
    '\u2010', // HYPHEN
    '\u2011': // NON-BREAKING HYPHEN
    return true
  default:
    return false
  }
}

// Encode converts a 6-character pattern into an int32 key.
// digits '0'..'9' -> 0..9, any dash-like rune -> 10 (wildcard).
// The key is the base-11 number composed from left-to-right digits.
func (c *Cache) Encode(pattern string) (int32, error) {
  // Use runes to correctly handle multi-byte dash characters.
  rs := []rune(pattern)
  if len(rs) != NumDigits {
    return 0, fmt.Errorf("pattern must be exactly %d characters", NumDigits)
  }

  var key int32 = 0
  for _, r := range rs {
    var v int32
    if r >= '0' && r <= '9' {
      v = int32(r - '0')
    } else if isDashRune(r) {
      v = 10
    } else {
      return 0, fmt.Errorf("invalid character %q in pattern", r)
    }
    key = key*Base + v
  }
  return key, nil
}

// Set marks a pattern as seen in the cache.
func (c *Cache) Set(pattern string) error {
  key, err := c.Encode(pattern)
  if err != nil {
    return err
  }
  c.mu.Lock()
  c.data[key] = struct{}{}
  c.mu.Unlock()
  return nil
}

// Exists checks whether a pattern was seen before.
func (c *Cache) Exists(pattern string) (bool, error) {
  key, err := c.Encode(pattern)
  if err != nil {
    return false, err
  }
  c.mu.RLock()
  _, ok := c.data[key]
  c.mu.RUnlock()
  return ok, nil
}

// Clear removes all entries but keeps the map's internal buckets (Go 1.21+).
// This avoids reallocation of buckets when reusing the map.
func (c *Cache) Clear() {
  c.mu.Lock()
  clear(c.data)
  c.mu.Unlock()
}

// Free releases the map reference; GC may reclaim the memory later.
func (c *Cache) Free() {
  c.mu.Lock()
  c.data = nil
  c.mu.Unlock()
}

// FreeLargeMap attempts to free memory and waits until the runtime reports
// that some heap memory has been released back to the OS.
// This is best-effort: it calls runtime.GC(), debug.FreeOSMemory(), and polls
// runtime.ReadMemStats until HeapReleased increases or timeout occurs.
func (c *Cache) FreeLargeMap(timeout time.Duration) error {
  // drop reference to big map
  c.mu.Lock()
  c.data = nil
  c.mu.Unlock()

  // encourage GC to run and get baseline stats
  runtime.GC()
  var before runtime.MemStats
  runtime.ReadMemStats(&before)

  // ask runtime to return freed memory to OS (best-effort)
  debug.FreeOSMemory()

  deadline := time.Now().Add(timeout)
  for {
      var cur runtime.MemStats
      runtime.ReadMemStats(&cur)
      // HeapReleased is the amount of memory returned to the OS.
      // If it increases, we have evidence of memory returned.
      if cur.HeapReleased > before.HeapReleased {
          return nil
      }
      if time.Now().After(deadline) {
          return fmt.Errorf("timeout waiting for OS memory release: before HeapReleased=%d cur HeapReleased=%d",
            before.HeapReleased, cur.HeapReleased)
      }
      time.Sleep(50 * time.Millisecond)
  }
}

// PrintMem prints quick runtime memory stats (in KB).
func (c *Cache) PrintMem(label string) {
  runtime.GC()
  var m runtime.MemStats
  runtime.ReadMemStats(&m)
  fmt.Printf("[%s] Alloc=%d KB Sys=%d KB HeapReleased=%d KB\n",
    label, m.Alloc/1024, m.Sys/1024, m.HeapReleased/1024)
}

func main() {
  cache := NewCache(MaxCombInt)
  fmt.Printf("created cache with capacity %d\n", cache.capacity)
  cache.PrintMem("initial")

  // sample usage
  examples := []string{"1-3-56", "0--3-5", "------", "123456", "1–3-56"} // includes en-dash example
  for _, p := range examples {
    if err := cache.Set(p); err != nil {
      fmt.Printf("Set(%q) error: %v\n", p, err)
      continue
    }
    ok, _ := cache.Exists(p)
    fmt.Printf("pattern=%q exists=%v\n", p, ok)
  }

  cache.PrintMem("after sets")

  // Clear but keep buckets (fast)
  cache.Clear()
  cache.PrintMem("after Clear (buckets kept)")

  // Refill some for demo, then FreeLargeMap
  for i := 0; i < 1000; i++ {
    // create simple patterns like "000000", "000001", ...
    s := fmt.Sprintf("%06d", i)
    cache.Set(s)
  }
  cache.PrintMem("after refill 1000")

  // Free and wait up to 5 seconds for OS release
  fmt.Println("FreeLargeMap: attempting to release memory to OS (5s timeout)...")
  if err := cache.FreeLargeMap(5 * time.Second); err != nil {
    fmt.Println("FreeLargeMap error:", err)
  } else {
    fmt.Println("FreeLargeMap: memory release observed (best-effort)")
  }
  cache.PrintMem("after FreeLargeMap")
}
~~~

<h2 id="section-10">Output</h2>

~~~text
➜  negative-cache go run main.go
created cache with capacity 1771561
[initial] Alloc=19180 KB Sys=23827 KB HeapReleased=160 KB
pattern="1-3-56" exists=true
pattern="0--3-5" exists=true
pattern="------" exists=true
pattern="123456" exists=true
pattern="1–3-56" exists=true
[after sets] Alloc=19180 KB Sys=23827 KB HeapReleased=160 KB
[after Clear (buckets kept)] Alloc=19180 KB Sys=24083 KB HeapReleased=160 KB
[after refill 1000] Alloc=19180 KB Sys=24083 KB HeapReleased=160 KB
FreeLargeMap: attempting to release memory to OS (5s timeout)...
FreeLargeMap: memory release observed (best-effort)
[after FreeLargeMap] Alloc=154 KB Sys=24083 KB HeapReleased=19504 KB
~~~

<h2 id="section-11">Interpreting the measurements</h2>

~~~text
[initial] Alloc=19180 KB Sys=23827 KB HeapReleased=160 KB
~~~

This run reported 19,180 KB allocated immediately after preallocation. Inserting five examples, clearing the cache and refilling a thousand entries barely changed that value. The map reused its storage.

After releasing the map, the sample reported 154 KB allocated and 19,504 KB returned to the operating system. These are measurements from one run. The runtime can retain memory for later use.

<h2 id="section-12">When a cached miss goes stale</h2>

A new product can turn yesterday’s miss into today’s match. Choose an expiry policy, invalidate on relevant changes and bound the number of distinct keys. Measure the cost against the database work actually avoided.

<h2 id="section-13">References</h2>

- [Example repository](https://github.com/Napat/negative-cache-with-base-n-encoding-in-golang)
- [Negative caching design](https://www.geeksforgeeks.org/system-design/negative-caching-system-design/)
- [Empty structs in Go](https://stackoverflow.com/a/37320521)
- [Optimizing Go map memory](https://labex.io/tutorials/go-how-to-optimize-map-memory-in-golang-437902)
- [Map memory retention](https://medium.com/@caring_smitten_gerbil_914/go-maps-and-hidden-memory-leaks-what-every-developer-should-know-17b322b177eb)
- [Comparing map value allocations](https://stackoverflow.com/questions/65258003/memory-allocation-of-mapintinterface-vs-mapintstruct)
