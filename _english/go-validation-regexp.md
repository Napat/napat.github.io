---
redirect_from: /en/blog/go-validation-regexp/
title: "Faster custom validation in Go with regexp.MustCompile"
description: "A benchmark comparing per-request regexp compilation with package variables, closures and sync.Once."
---

<details class="contents">
  <summary>Contents</summary>
  <ul>
    <li><a href="#section-1">A custom rule for product IDs</a></li>
    <li><a href="#section-2">Why the callback gets expensive</a></li>
    <li><a href="#section-3">Three ways to reuse the matcher</a></li>
    <li><a href="#section-4">Benchmarking all four versions</a></li>
    <li><a href="#section-5">Reading the output</a></li>
    <li><a href="#section-6">What I took from the review</a></li>
  </ul>
</details>

A small detail caught my eye during a Go code review. A custom validation rule looked fine, but each request was paying to compile exactly the same regular expression.

<figure><a href="/assets/blog/go-validation-regexp/01.png"><img alt="Compiling a pattern on every request versus reusing a compiled expression" decoding="async" height="559" loading="lazy" src="/assets/blog/go-validation-regexp/01.png" width="1024"/></a><figcaption>Compiling a pattern on every request versus reusing a compiled expression</figcaption></figure>

<h2 id="section-1">A custom rule for product IDs</h2>

Suppose a product ID must start with `PROD-` followed by exactly four digits. We can register a `product_id` rule with the validator and use it in a struct tag. Look at what happens inside the callback.

~~~go
package main

import (
    "fmt"
    "regexp"

    "github.com/go-playground/validator/v10"
)

type CreateProductRequest struct {
  Name      string `validate:"required"`
  ProductID string `validate:"required,product_id"` // เรียกใช้ Custom Tag ตรงนี้
}

func main() {
  v := validator.New()

  // ⚠️ จำโค้ดส่วนนี้ไว้ให้ดี นี่คือจุดเริ่มต้นของปัญหา! ⚠️
  v.RegisterValidation("product_id", func(fl validator.FieldLevel) bool {
    re := regexp.MustCompile(`^PROD-\d{4}$`)
    return re.MatchString(fl.Field().String())
  })

  req := CreateProductRequest{
    Name:      "Mechanical Keyboard",
    ProductID: "PROD-9999",
  }

  if err := v.Struct(req); err != nil {
    fmt.Println("Validation Failed:", err)
  } else {
    fmt.Println("Validation Passed! 🎉")
  }
}
~~~

<h2 id="section-2">Why the callback gets expensive</h2>

`regexp.MustCompile` parses the pattern and prepares a matcher. Put that call inside the validator and every product incurs the setup cost. The pattern is constant, so the only thing that changes between requests is the value to match.

<h2 id="section-3">Three ways to reuse the matcher</h2>

A package variable compiles the expression when the package loads. This is the shortest version for a constant pattern.

~~~go
// Compile ครั้งเดียวตอนเริ่มโปรแกรม
  var productIDRegex = regexp.MustCompile(`^PROD-\d{4}$`)

  func SetupValidator() *validator.Validate {
    v := validator.New()
    v.RegisterValidation("product_id", func(fl validator.FieldLevel) bool {
      return productIDRegex.MatchString(fl.Field().String())
    })
    return v
}
~~~

A closure keeps the pattern local to validator setup. The function you register retains access to the compiled expression.

~~~go
func SetupValidator() *validator.Validate {
  v := validator.New()

  // Compile 1 ครั้ง ตอนเรียก SetupValidator
  re := regexp.MustCompile(`^PROD-\d{4}$`)

  v.RegisterValidation("product_id", func(fl validator.FieldLevel) bool {
    // ฟังก์ชันด้านในจะจำค่า re เอาไว้ใช้งาน
    return re.MatchString(fl.Field().String())
  })
  return v
}
~~~

With `sync.Once`, the first call initializes the matcher. This can be useful if few requests ever reach the rule.

~~~go
import "sync"

func newSyncOnceValidator() func(string) bool {
  var (
    once sync.Once
    re   *regexp.Regexp
  )

  return func(val string) bool {
    // โค้ดใน once.Do จะทำงานแค่ "ครั้งแรกครั้งเดียว" ตลอดอายุของโปรแกรม
    once.Do(func() {
      re = regexp.MustCompile(`^PROD-\d{4}$`)
    })
    return re.MatchString(val)
  }
}
~~~

<h2 id="section-4">Benchmarking all four versions</h2>

Create a small Go module and give each version the same input. Keeping setup outside the measured loop makes it easier to see the difference in the work done per call.

~~~shell
mkdir go-custom-validate
cd go-custom-validate
go mod init go-custom-validate
~~~

~~~go
package main

import (
  "regexp"
  "sync"
  "testing"
)

// ❌ 1. แบบที่มีปัญหา (Compile ทุกครั้ง)
func badValidator(val string) bool {
  re := regexp.MustCompile(`^PROD-\d{4}$`)
  return re.MatchString(val)
  }

// ✅ 2. แบบ Package Variable
var compiledRegex = regexp.MustCompile(`^PROD-\d{4}$`)
  func pkgValidator(val string) bool {
  return compiledRegex.MatchString(val)
}

// ✅ 3. แบบ Closure
func newClosureValidator() func(string) bool {
  re := regexp.MustCompile(`^PROD-\d{4}$`)
  return func(val string) bool { return re.MatchString(val) }
}

// ✅ 4. แบบ sync.Once
func newSyncOnceValidator() func(string) bool {
  var once sync.Once
  var re *regexp.Regexp
  return func(val string) bool {
    once.Do(func() { re = regexp.MustCompile(`^PROD-\d{4}$`) })
    return re.MatchString(val)
  }
}

// --- โค้ดสำหรับ Benchmark ---

func BenchmarkBadValidator(b *testing.B) {
  for i := 0; i < b.N; i++ { badValidator("PROD-1234") }
}
func BenchmarkPkgValidator(b *testing.B) {
  for i := 0; i < b.N; i++ { pkgValidator("PROD-1234") }
}
func BenchmarkClosureValidator(b *testing.B) {
  v := newClosureValidator()
  b.ResetTimer()
  for i := 0; i < b.N; i++ { v("PROD-1234") }
}
func BenchmarkSyncOnceValidator(b *testing.B) {
  v := newSyncOnceValidator()
  b.ResetTimer()
  for i := 0; i < b.N; i++ { v("PROD-1234") }
}
~~~

Run the benchmark with allocation reporting enabled.

~~~shell
go test -bench=. -benchmem  # ถ้า git clone project นี้ถ้ามารถใช้ make bench ได้เลย
~~~

~~~text
go test -bench=. -benchmem
goos: darwin
goarch: arm64
pkg: go-custam-validate
cpu: Apple M4 Pro
BenchmarkBadValidator-12                  461996                2246 ns/op            4530 B/op        59 allocs/op
BenchmarkPkgValidator-12                21121894                60.37 ns/op            0 B/op          0 allocs/op
BenchmarkClosureValidator-12            21938026                55.90 ns/op            0 B/op          0 allocs/op
BenchmarkSyncOnceValidator-12           20153840                57.84 ns/op            0 B/op          0 allocs/op
PASS
ok      go-custam-validate      5.601s
~~~

<h2 id="section-5">Reading the output</h2>

The suffix on a benchmark name gives the GOMAXPROCS setting. The next column shows how many iterations Go ran. Compare the average time in nanoseconds, the bytes allocated and the number of allocations per operation.

On this Apple M4 Pro, the original callback took 2,246 ns and allocated 4,530 bytes across 59 allocations per operation. The three versions that reused the matcher ran in about 56–60 ns with zero allocations in the measured loop.

<h2 id="section-6">What I took from the review</h2>

Compiling a fixed expression once made this particular benchmark roughly 40 times faster. For a validation rule on a busy API, start with the simplest place to keep the compiled expression and measure the difference with your own input.

- [Source and benchmarks on GitHub](https://github.com/Napat/go-custom-validate)
