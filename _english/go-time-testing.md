---
redirect_from: /en/blog/go-time-testing/
title: "Testing time.Sleep and retries with Go 1.25"
description: "Compare an injected clock with testing/synctest and see how to test retry logic without waiting for real time."
---

<details class="contents">
  <summary>Contents</summary>
  <ul>
    <li><a href="#section-1">A small service with a real delay</a></li>
    <li><a href="#section-2">A retry loop with timeouts</a></li>
    <li><a href="#section-6">Run the examples in GitHub Actions</a></li>
    <li><a href="#section-7">Choosing an approach</a></li>
  </ul>
</details>

A function sleeps for three seconds. That sounds harmless until every run of the test suite includes the same wait. Here are two ways to make the test faster while still checking what the code does as time passes.

<figure><a href="/assets/blog/go-time-testing/01.png"><img alt="Comparing an injected clock with a testing/synctest bubble in Go 1.25" decoding="async" height="572" loading="lazy" src="/assets/blog/go-time-testing/01.png" width="1024"/></a><figcaption>Comparing an injected clock with a testing/synctest bubble in Go 1.25</figcaption></figure>

<h2 id="section-1">A small service with a real delay</h2>

Set up the project and its Makefile. The targets let us run the slow version and both alternatives independently.

~~~shell
# สร้างโฟลเดอร์และเข้าไปที่โปรเจกต์
mkdir go-testtime-fastforward
cd go-testtime-fastforward

# Init Go Module
go mod init github.com/Napat/go-testtime-fastforward
~~~

~~~makefile
.PHONY: generate test test-bad test-di test-sync test-sync-error test-godmode run run-godmode tidy

# ดึง dependencies อัตโนมัติ (รันหลังจากเขียนโค้ดเสร็จ)
tidy:
  go mod tidy

# สร้างไฟล์ Mock ทั้งโปรเจกต์
generate:
  go generate ./...

# รันโค้ด Basic Production
run:
  go run cmd/basic/main.go

# รันโค้ด GodMode
run-godmode:
  go run cmd/godmode/main.go

# รันเทสตัวที่มีปัญหา (จะเห็นว่าช้า)
test-bad:
  go test -v ./internal/service -run TestBadTask

# รันเทสตัวที่แก้ด้วย DI (เร็วปรู๊ด)
test-di:
  go test -v ./internal/service -run TestDITask

# ❌ รันเทส synctest แบบผิดวิธี (รันแล้วจะพัง เพื่อให้เห็นปัญหา)
test-sync-error:
  go test -v ./internal/service -run TestSyncTest_WrongBackgroundWorker

# ✅ รันเทส synctest ตัวที่รันผ่านและใช้งานถูกวิธี
test-sync:
  go test -v ./internal/service -run "TestSyncTest_Process|TestSyncTest_BackgroundWorker"

# ✅ รันเทส GodMode fast-forward
test-godmode:
  go test -v ./cmd/godmode -run TestRetryTimeout_GodMode

# รันเทสที่ถูกต้องทุกอย่างรวดเดียว
test: test-bad test-di test-sync test-godmode
~~~

This service calls `time.Sleep` directly. A normal test has to wait for the entire delay.

~~~go
package service

import "time"

type BadTaskService struct{}

func NewBadTaskService() *BadTaskService {
  return &BadTaskService{}
}

func (s *BadTaskService) Process() (string, error) {
  // ปัญหา: โค้ดนี้ผูกมัดกับ package time โดยตรง (Tightly Coupled)
  time.Sleep(3 * time.Second)
  return "done", nil
}
~~~

**Injecting a clock** puts the operations that depend on time behind an interface. Production code uses the real clock and a test can provide a substitute.

~~~go
package clock

import "time"

//go:generate mockgen -source=./clock.go -destination=./mock_clock/clock_mock.go -package=mock_clock

// IClock คือ Interface สำหรับจัดการเวลา เอาไว้ครอบ time ปกติ
type IClock interface {
  Now() time.Time
  Sleep(d time.Duration)
}

// RealClock คือตัวจัดการเวลาที่จะใช้รันจริงบน Production
type RealClock struct{}

func NewRealClock() *RealClock             { return &RealClock{} }
func (c *RealClock) Now() time.Time        { return time.Now() }
func (c *RealClock) Sleep(d time.Duration) { time.Sleep(d) }
~~~

~~~go
package service

import (
  "time"

  "github.com/Napat/go-testtime-fastforward/pkg/clock"
)

type DITaskService struct {
  clock clock.IClock // เก็บ Dependency ไว้ใน Struct
}

// Inject Dependency เข้ามาตอนสร้าง Struct
func NewDITaskService(clock clock.IClock) *DITaskService {
  return &DITaskService{clock: clock}
}

func (s *DITaskService) Process() (string, error) {
  // เรียกใช้ Sleep ผ่าน Interface แทน time.Sleep() ตรงๆ
  s.clock.Sleep(3 * time.Second)
  return "done", nil
}
~~~

The mock lets the test check that the service asked for the right delay.

~~~go
package service_test

import (
  "testing"
  "time"

  "github.com/stretchr/testify/assert"
  "go.uber.org/mock/gomock"

  "github.com/Napat/go-testtime-fastforward/internal/service"
  "github.com/Napat/go-testtime-fastforward/pkg/clock/mock_clock"
)

func TestDITask_Process(t *testing.T) {
  ctrl := gomock.NewController(t)
  defer ctrl.Finish()

  mockClock := mock_clock.NewMockIClock(ctrl)

  // ตั้งค่าการทำงานของ Mock ให้คาดหวังว่าจะถูกเรียกด้วย Sleep(3 * time.Second) และจะถูกเรียกแค่ 1 ครั้ง
  mockClock.EXPECT().Sleep(3 * time.Second).Times(1)

  // Inject Mock เข้าไปใน Service
  svc := service.NewDITaskService(mockClock)

  start := time.Now()
  res, err := svc.Process()
  duration := time.Since(start)

  assert.NoError(t, err)
  assert.Equal(t, "done", res)

  // log ให้เห็นว่ามันเทสผ่านไจริงๆ และใช้เวลาไปแค่ไหน
  assert.True(t, duration < 100*time.Millisecond)
  t.Logf("DI task ใช้เวลาไปแค่: %v (นี่แหละพลังของ Fast-Forward!)", duration)
}
~~~

**Using testing/synctest** lets the unchanged service run in a test bubble with virtual time. When the goroutines in the bubble are durably blocked, time can advance to the next timer. The examples include a background worker and a test that deliberately demonstrates incorrect synchronization.

~~~go
package service_test

import (
  "testing"
  "testing/synctest"
  "time"

  "github.com/Napat/go-testtime-fastforward/internal/service"
  "github.com/stretchr/testify/assert"
)

// ---------------------------------------------------
// 1. เคสการใช้งานจริง
// ---------------------------------------------------
func TestSyncTest_Process(t *testing.T) {
  synctest.Test(t, func(t *testing.T) {
    svc := service.NewBadTaskService()
    start := time.Now()

    // 3 วินาทีที่รออยู่ใน Process() จะถูกสคิปข้ามไปทันที!
    res, err := svc.Process()
    duration := time.Since(start)

    assert.NoError(t, err)
    assert.Equal(t, "done", res)
    assert.Equal(t, 3*time.Second, duration)
    t.Logf("Synctest ข้ามเวลาไป 3 วินาทีแบบไม่ต้องรอ")
  })
}

// ---------------------------------------------------
// ❌ 2. หลุมพราง: ใช้ synctest.Wait() ผิดวิธี
// ---------------------------------------------------
func TestSyncTest_WrongBackgroundWorker(t *testing.T) {
  synctest.Test(t, func(t *testing.T) {
    done := false

    go func() {
      time.Sleep(5 * time.Second)
      done = true
    }()

    // Wait() ไม่ได้รอให้ Goroutine ทำงานจนเสร็จ
    // มันแค่รอให้ Goroutine "เข้าสู่สถานะ Blocked"
    // ซึ่งพอ Sleep ปุ๊บ มันก็ถือว่า Blocked แล้ว และจะทำให้ไม่ได้การันตีว่า done จะเป็น true หรือไม่
    synctest.Wait()

    // จุดนี้ done ยังเป็น false อยู่ เทสจะพัง
    assert.True(t, done)
  })
}

// ---------------------------------------------------
// ✅ 3. วิธีแก้: ใช้ Channel รอให้งานเสร็จอย่างถูกต้อง
// ---------------------------------------------------
func TestSyncTest_ExampleWithBackgroundWorker(t *testing.T) {
  synctest.Test(t, func(t *testing.T) {
    done := false

    // 1. สร้าง Channel เพื่อใช้ส่งสัญญาณบอกตัวหลักว่างานเสร็จแล้ว
    ch := make(chan struct{})

    go func() {
      time.Sleep(5 * time.Second)
      done = true
      close(ch) // ปิด Channel เพื่อส่งสัญญาณว่างานเสร็จแล้ว
    }()

    // 3. สั่งให้ตัวหลัก "รอ" จนกว่า Channel จะถูกปิด
    // จังหวะนี้แหละที่ตัวย่อยก็รอ (Sleep) ตัวหลักก็รอ (Channel)
    // synctest จะเห็นว่า Blocked ทั้งคู่ มันเลยเร่งเวลาข้าม 5 วินาทีให้ทันที!
    <-ch

    assert.True(t, done)
    t.Logf("Goroutine ทำงานเสร็จสมบูรณ์ ไม่มีอาการค้างใน Bubble แล้ว")
  })
}
~~~

Here is the failure from the deliberately incorrect example.

~~~text
=== RUN   TestSyncTest_WrongBackgroundWorker
    synctest_task_test.go:49:
                Error Trace:    /go-testtime-fastforward/internal/service/synctest_task_test.go:49
                Error:          Should be true
                Test:           TestSyncTest_WrongBackgroundWorker
--- FAIL: TestSyncTest_WrongBackgroundWorker (0.00s)
panic: deadlock: main bubble goroutine has exited but blocked goroutines remain [recovered, repanicked]
...
~~~

Use the example program and these commands to compare the different approaches.

~~~go
package main

import (
  "fmt"
  "log"

  "github.com/Napat/go-testtime-fastforward/internal/service"
  "github.com/Napat/go-testtime-fastforward/pkg/clock"
)

func main() {
  // 1. สร้างของจริง (Real Implementation) ที่เรียกใช้เวลาของระบบปฏิบัติการจริงๆ
  realClock := clock.NewRealClock()

  // 2. ฉีดของจริงเข้าไปใน Service
  svc := service.NewDITaskService(realClock)

  fmt.Println("🚀 Starting process... (It will take 3 seconds in real life)")

  // 3. เรียกใช้งาน
  res, err := svc.Process()
  if err != nil {
    log.Fatalf("Process failed: %v", err)
  }

  fmt.Printf("✅ Process result: %s\n", res)
}
~~~

~~~shell
# 1. ให้ Go จัดการดาวน์โหลดแพ็กเกจทุกอย่างที่เราเรียกใช้ในโค้ดให้แบบอัตโนมัติ
make tidy

# 2. ให้ Go สร้างไฟล์ Mock เตรียมไว้สำหรับการเทส
make generate

# 3. ลองรันเทสตัวที่มีปัญหา (ดูสิว่ามันค้างไป 3 วิ)
make test-bad

# 4. ลองรันเทสด้วยท่า DI (เร็วปรู๊ด)
make test-di

# 5. ลองรันท่า synctest แบบผิดๆ (ดูหน้าตาตอนมัน Panic)
make test-sync-error

# 6. ลองรันท่า synctest แบบถูกวิธี (เร็วปรู๊ดแถมโค้ดคลีน)
make test-sync

# 7. ลองรันของจริง (จะเห็นว่าบนโปรดักชันมันก็ยังหน่วง 3 วินาทีจริงๆ ตามสเปก)
make run
~~~

<h2 id="section-2">A retry loop with timeouts</h2>

<figure><a href="/assets/blog/go-time-testing/02.png"><img alt="A retry test running on virtual time" decoding="async" height="559" loading="lazy" src="/assets/blog/go-time-testing/02.png" width="1024"/></a><figcaption>A retry test running on virtual time</figcaption></figure>

<h3 id="section-3">How retries slow down a test suite</h3>

Consider a processor that fetches a feed over HTTP. Each slow attempt can use up a five-second timeout, followed by a delay before the next try. Even a single test can take close to twenty seconds.

~~~go
package main

import (
  "context"
  "errors"
  "fmt"
  "log"
  "time"
)

// 1. กำหนด Interface สำหรับ HTTP Client
type HTTPClient interface {
  Get(ctx context.Context, url string) error
}

// 2. สร้างตัวประมวลผล (Processor)
type RssProcessor struct {
  client HTTPClient
}

func NewRssProcessor(client HTTPClient) *RssProcessor {
  return &RssProcessor{client: client}
}

// 3. ลอจิกหลัก: โหลดข้อมูล ถ้าเกิน 5 วิให้ตัดทิ้ง และรอ 1 วิเพื่อลองใหม่ (ทำสูงสุด 3 ครั้ง)
func (p *RssProcessor) Process(url, outFile string) error {
  const maxRetries = 3

  for attempt := 1; attempt <= maxRetries; attempt++ {
    log.Printf("Attempt %d: เริ่มดึงข้อมูลจาก %s", attempt, url)

    // ตั้งเวลา Timeout ที่ 5 วินาที
    ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
    err := p.client.Get(ctx, url)
    cancel()

    if err == nil {
      log.Printf("Attempt %d: สำเร็จ!", attempt)
      return nil // สำเร็จ!
    }

    if errors.Is(err, context.DeadlineExceeded) {
      log.Printf("Attempt %d: หมดเวลา (Timeout)! รอ 1 วินาทีก่อนลองใหม่...", attempt)
      if attempt < maxRetries {
        time.Sleep(1 * time.Second) // รอ 1 วิ ก่อนลองใหม่
      }
      continue
    }

    log.Printf("Attempt %d: พังด้วยสาเหตุอื่น: %v", attempt, err)
    return err
  }
  return fmt.Errorf("ล้มเหลวหลังจากการพยายาม %d ครั้ง", maxRetries)
}

// =====================================================================

// 4. สร้าง Client จำลองสำหรับใช้งานจริง (สมมติว่าเน็ตช้ามาก ใช้เวลาโหลด 10 วิ)
type RealSlowClient struct{}

func (c *RealSlowClient) Get(ctx context.Context, url string) error {
  log.Printf("  [Client] กำลังพยายามเชื่อมต่อ... (สมมติว่าปกติต้องใช้เวลา 10 วินาทีถึงจะเสร็จ)")

  select {
  case <-time.After(10 * time.Second):
    log.Printf("  [Client] โหลดเสร็จแล้ว!")
    return nil
  case <-ctx.Done():
    log.Printf("  [Client] ถูกยกเลิกกลางคัน เพราะ: %v", ctx.Err())
    return ctx.Err()
  }
  }

  // 5. ฟังก์ชัน Main สำหรับรันทดสอบบนโลกจริง
  func main() {
  log.Println("=== เริ่มการทำงานแบบเวลาจริง (Real Time) ===")
  startTime := time.Now()

  // สร้าง Client และ Processor
  client := &RealSlowClient{}
  processor := NewRssProcessor(client)

  // สั่งรันโปรแกรม
  err := processor.Process("http://slow.com", "out.txt")

  // สรุปผลการทำงาน
  duration := time.Since(startTime)
  fmt.Println("--------------------------------------------------")
  if err != nil {
    log.Printf("จบการทำงานแบบมี Error: %v", err)
  } else {
    log.Println("จบการทำงานสำเร็จ!")
  }
  log.Printf("=== ใช้เวลาไปทั้งหมด: %v ===", duration)
}
~~~

~~~text
make run-godmode
go run cmd/godmode/main.go
2026/02/23 00:22:01 === เริ่มการทำงานแบบเวลาจริง (Real Time) ===
2026/02/23 00:22:01 Attempt 1: เริ่มดึงข้อมูลจาก http://slow.com
2026/02/23 00:22:01   [Client] กำลังพยายามเชื่อมต่อ... (สมมติว่าปกติต้องใช้เวลา 10 วินาทีถึงจะเสร็จ)
2026/02/23 00:22:06   [Client] ถูกยกเลิกกลางคัน เพราะ: context deadline exceeded
2026/02/23 00:22:06 Attempt 1: หมดเวลา (Timeout)! รอ 1 วินาทีก่อนลองใหม่...
2026/02/23 00:22:07 Attempt 2: เริ่มดึงข้อมูลจาก http://slow.com
2026/02/23 00:22:07   [Client] กำลังพยายามเชื่อมต่อ... (สมมติว่าปกติต้องใช้เวลา 10 วินาทีถึงจะเสร็จ)
2026/02/23 00:22:12   [Client] ถูกยกเลิกกลางคัน เพราะ: context deadline exceeded
2026/02/23 00:22:12 Attempt 2: หมดเวลา (Timeout)! รอ 1 วินาทีก่อนลองใหม่...
2026/02/23 00:22:13 Attempt 3: เริ่มดึงข้อมูลจาก http://slow.com
2026/02/23 00:22:13   [Client] กำลังพยายามเชื่อมต่อ... (สมมติว่าปกติต้องใช้เวลา 10 วินาทีถึงจะเสร็จ)
2026/02/23 00:22:18   [Client] ถูกยกเลิกกลางคัน เพราะ: context deadline exceeded
2026/02/23 00:22:18 Attempt 3: หมดเวลา (Timeout)! รอ 1 วินาทีก่อนลองใหม่...
--------------------------------------------------
2026/02/23 00:22:18 จบการทำงานแบบมี Error: ล้มเหลวหลังจากการพยายาม 3 ครั้ง
2026/02/23 00:22:18 === ใช้เวลาไปทั้งหมด: 17.006133917s ===
~~~

<h3 id="section-4">Put the retry loop inside a test bubble</h3>

Substitute a predictable client for the external service. Let the production retry code handle the timeouts inside the bubble. The simulated delays now pass without the same wait on the wall clock.

~~~go
package main_test

import (
  "context"
  "testing"
  "testing/synctest"
  "time"

  main "github.com/Napat/go-testtime-fastforward/cmd/godmode"

  "github.com/stretchr/testify/assert"
)

// ตัวจำลองเน็ตช้า (โหลด 10 วินาที)
type SlowClient struct {
  callCount int
}

func (c *SlowClient) Get(ctx context.Context, url string) error {
  c.callCount++
  // รอ 10 วิ (จำลองเน็ตช้า) หรือรอจนกว่า Context จะถูกยกเลิก (Timeout)
  select {
  case <-time.After(10 * time.Second):
    return nil
  case <-ctx.Done():
    return ctx.Err()
  }
}

func TestRetryTimeout_GodMode(t *testing.T) {
  // 1. สร้าง "ไทม์แมชชีน" (Time Bubble) ด้วย synctest
  synctest.Test(t, func(t *testing.T) {
    client := &SlowClient{}
    processor := main.NewRssProcessor(client)

    done := make(chan struct{})

    // 2. รันโปรแกรมใน Goroutine
    go func() {
      _ = processor.Process("http://slow.com", "out.txt")
      close(done)
    }()

    // 3. รอให้ Goroutine เข้าสู่สถานะ "รอ/Sleep"
    synctest.Wait()
    assert.Equal(t, 1, client.callCount) // เพิ่งเริ่มทำครั้งแรก

    // ⏩ 4. Fast-forward 6 วินาที!
    // สิ่งที่เกิดขึ้นในช่วง 6 วิ
    // - วิที่ 5: Context Timeout -> ยกเลิกการโหลดครั้งที่ 1
    // - วิที่ 5-6: โปรแกรมหลัก time.Sleep(1s) เพื่อรอ Retry
    // - วิที่ 6: เริ่มการโหลดครั้งที่ 2 (callCount จะขยับเป็น 2)
    time.Sleep(6 * time.Second)
    synctest.Wait()
    assert.Equal(t, 2, client.callCount)

    // ⏩ Fast-forward 6 วินาที (รวมเป็น 12s)
    time.Sleep(6 * time.Second)
    synctest.Wait()
    assert.Equal(t, 3, client.callCount)

    // ⏩ Fast-forward 6 วินาที (รวมเป็น 18s) เพื่อให้จบโควต้า 3 ครั้ง
    time.Sleep(6 * time.Second)
    synctest.Wait()

    // 5. ตรวจสอบว่าโปรแกรมจบการทำงานจริงๆ ไม่ค้าง (No Deadlock)
    select {
    case <-done:
      t.Log("✅ โปรแกรมทำงานเสร็จสิ้นตามที่คาดหวัง")
    default:
      t.Errorf("Program should have finished by now")
    }
  })
}
~~~

~~~text
make test-godmode
go test -v ./cmd/godmode -run TestRetryTimeout_GodMode
=== RUN   TestRetryTimeout_GodMode
2000/01/01 07:00:00 Attempt 1: เริ่มดึงข้อมูลจาก http://slow.com
2000/01/01 07:00:05 Attempt 1: หมดเวลา (Timeout)! รอ 1 วินาทีก่อนลองใหม่...
2000/01/01 07:00:06 Attempt 2: เริ่มดึงข้อมูลจาก http://slow.com
2000/01/01 07:00:11 Attempt 2: หมดเวลา (Timeout)! รอ 1 วินาทีก่อนลองใหม่...
2000/01/01 07:00:12 Attempt 3: เริ่มดึงข้อมูลจาก http://slow.com
2000/01/01 07:00:17 Attempt 3: หมดเวลา (Timeout)! รอ 1 วินาทีก่อนลองใหม่...
    main_test.go:69: ✅ โปรแกรมทำงานเสร็จสิ้นตามที่คาดหวัง
--- PASS: TestRetryTimeout_GodMode (0.00s)
PASS
ok      github.com/Napat/go-testtime-fastforward/cmd/godmode    0.721s
~~~

<h3 id="section-5">Why the logs start in 2000</h3>

The virtual clock in this example starts at midnight UTC on 1 January 2000. On my machine in Thailand the same instant appears as 07:00. The timestamps show the three attempts and the intervening waits even though the test itself reports 0.00 seconds.

<h2 id="section-6">Run the examples in GitHub Actions</h2>

The workflow runs the tests on every configured change. The real sleep still costs three seconds. The virtual-time cases can exercise longer sequences without adding those same delays to CI.

~~~yaml
name: CI run tests
run-name: ${% raw %}{{ github.actor }}{% endraw %} is testing out GitHub Actions 🚀

on:
  push:
    branches: ["main", "master"]
  pull_request:
    branches: ["main", "master"]

jobs:
  test:
    name: Run Tests
    runs-on: ubuntu-latest
    steps:
      - name: Checkout code
        uses: actions/checkout@v4

      - name: Set up Go
        uses: actions/setup-go@v5
        with:
          go-version: "1.26"
          check-latest: true

      - name: Run Tests
        run: make test
~~~
<figure><a href="/assets/blog/go-time-testing/03.png"><img alt="Test output from GitHub Actions" decoding="async" height="564" loading="lazy" src="/assets/blog/go-time-testing/03.png" width="1024"/></a><figcaption>Test output from GitHub Actions</figcaption></figure>

<h2 id="section-7">Choosing an approach</h2>

An injected clock is a good fit when time is an explicit dependency of the service. A test bubble is useful when existing Go code already relies on timers, sleeps or deadlines. Keep external I/O controlled and make sure the test waits for the worker’s result before asserting.

- [Example repository and Makefile](https://github.com/Napat/go-testtime-fastforward)
