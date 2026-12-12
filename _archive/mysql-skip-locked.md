---
title: "ออกแบบ Queue ด้วย MySQL 8 SKIP LOCKED"
original_date: "2026-06-05"
original_url: "https://medium.com/@napatrc/%E0%B8%AD%E0%B8%AD%E0%B8%81%E0%B9%81%E0%B8%9A%E0%B8%9A-queue-%E0%B8%94%E0%B9%89%E0%B8%A7%E0%B8%A2-mysql-8-skip-locked-938fd29b1753"
subject: "MySQL · Go"
topics: "MySQL,Go"
description: "ออกแบบคิวงานให้หลาย worker ทำงานพร้อมกันด้วย MySQL 8, SKIP LOCKED และตัวอย่าง GORM"
image: "/assets/blog/mysql-skip-locked/01.png"
preview: "/assets/blog/mysql-skip-locked/preview.webp"
---

<details class="contents">
  <summary>สารบัญ</summary>
  <ul>
    <li><a href="#section-1">เริ่มจากตาราง job_queues</a></li>
    <li><a href="#section-2">ทำไม SELECT ธรรมดาไม่พอ</a></li>
    <li><a href="#section-3">FOR UPDATE ธรรมดา: ถูกต้องแต่รอ lock</a></li>
    <li><a href="#section-4">NOWAIT: ไม่รอ แต่ให้ error ทันที</a></li>
    <li><a href="#section-5">SKIP LOCKED: ข้ามแถวที่ถูก lock แล้วหยิบงานถัดไป</a></li>
    <li><a href="#section-6">Reserve งานหลัง lock สำเร็จ</a></li>
    <li><a href="#section-7">Model ใน Golang + GORM</a></li>
    <li><a href="#section-8">Fetch งานอย่างปลอดภัยด้วย transaction</a></li>
    <li><a href="#section-9">Mark งานว่าเสร็จหรือล้มเหลว</a></li>
    <li><a href="#section-10">Worker loop</a></li>
    <li><a href="#section-11">ข้อดีของการใช้ MySQL เป็น queue</a></li>
    <li><a href="#section-15">ข้อจำกัดที่ต้องรับรู้ก่อนใช้จริง</a></li>
    <li><a href="#section-20">Checklist ก่อนขึ้น production</a></li>
    <li><a href="#section-21">สรุป</a></li>
    <li><a href="#section-22">References</a></li>
  </ul>
</details>

<p class="standfirst">ทำ worker queue จาก database table ให้ทำงานพร้อมกันได้จริง โดยไม่ต้องเพิ่ม message broker ตั้งแต่วันแรก</p>

<p>งานเบื้องหลัง เช่น ส่งอีเมล, ตัดรอบ payment, generate report, sync ข้อมูลไป third-party หรือสร้างไฟล์ PDF มักถูกแยกออกจาก request หลักเพื่อไม่ให้ผู้ใช้ต้องรอนาน ระบบแบบนี้มักถูกเรียกรวม ๆ ว่า queue หรือ background job.</p>

<p>ถ้าระบบมี scale ใหญ่หรือมี requirement ซับซ้อน เครื่องมืออย่าง Redis, RabbitMQ, Kafka หรือ SQS ยังเป็นตัวเลือกที่เหมาะกว่า แต่ในหลายโปรเจกต์ โดยเฉพาะระบบขนาดเล็กถึงกลางที่ใช้ MySQL อยู่แล้ว การเพิ่ม message broker อีกตัวอาจทำให้ infrastructure ซับซ้อนเกินความจำเป็น</p>

<p>MySQL 8 มี feature ที่ช่วยให้เราทำ queue จากตารางฐานข้อมูลได้ดีขึ้นมาก นั่นคือ</p>

~~~sql
SELECT ... FOR UPDATE SKIP LOCKED
~~~

<p>บทความนี้จะค่อยพาไล่ดูการใช้งาน SELECT ธรรมดา, FOR UPDATE, FOR UPDATE NOWAIT และ FOR UPDATE SKIP LOCKED ต่างกันอย่างไร จากนั้นจึงต่อด้วยตัวอย่าง worker ด้วย Golang + GORM ที่พร้อมเอาไปปรับใช้จริง</p>

<figure><a href="/assets/blog/mysql-skip-locked/01.png"><img alt="Worker สามตัวเลือกแถวงานที่ต่างกันใน MySQL ด้วย SKIP LOCKED" decoding="async" height="576" loading="lazy" src="/assets/blog/mysql-skip-locked/01.png" width="1024"/></a></figure>

<h2 id="section-1">เริ่มจากตาราง job_queues</h2>

<p>ก่อนคุยเรื่อง lock มาดูตารางที่เราจะใช้เป็นตัวอย่างกันก่อน ตารางนี้เก็บงานที่รอ worker มาหยิบไปทำ และมีฟิลด์สำหรับ retry, timeout, audit และการ cleanup ภายหลัง</p>

~~~sql
CREATE TABLE job_queues (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  payload JSON NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'pending',
  attempts INT NOT NULL DEFAULT 0,
  max_attempts INT NOT NULL DEFAULT 3,
  reserved_at DATETIME DEFAULT NULL,
  completed_at DATETIME DEFAULT NULL,
  failed_at DATETIME DEFAULT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_fetch_pending (status, id),
  KEY idx_fetch_timeout (status, reserved_at, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
~~~

<p>ใส่ข้อมูลตัวอย่าง</p>

~~~sql
INSERT INTO job_queues (id, payload, status, attempts, max_attempts, reserved_at) VALUES
  (1, JSON_OBJECT('type', 'send_email', 'user_id', 101), 'pending', 0, 3, NULL),
  (2, JSON_OBJECT('type', 'generate_pdf', 'order_id', 9001), 'pending', 0, 3, NULL),
  (3, JSON_OBJECT('type', 'sync_partner', 'order_id', 9002), 'pending', 0, 3, NULL),
  (4, JSON_OBJECT('type', 'send_sms', 'user_id', 102), 'pending', 0, 3, NULL);
~~~

<p>สถานะเริ่มต้นของ queue จะประมาณนี้</p>

~~~text
+----+----------------+---------+----------+--------------+
| id | job_type       | status  | attempts | reserved_at  |
+----+----------------+---------+----------+--------------+
|  1 | send_email     | pending |        0 | NULL         |
|  2 | generate_pdf   | pending |        0 | NULL         |
|  3 | sync_partner   | pending |        0 | NULL         |
|  4 | send_sms       | pending |        0 | NULL         |
+----+----------------+---------+----------+--------------+
~~~

<p>แนวคิดหลักคือ worker หลายตัวจะเข้ามาหยิบงานจากตารางเดียวกันพร้อมกัน ถ้า worker ตัวหนึ่ง lock แถวที่ 1 อยู่ worker ตัวอื่นไม่ควรยืนรอแถวเดิม แต่ควรข้ามไปหยิบแถวถัดไปที่ยังว่างได้</p>

<h2 id="section-2">ทำไม SELECT ธรรมดาไม่พอ</h2>

<p>ถ้า worker ดึงงานด้วย query ธรรมดาแบบนี้</p>

~~~sql
SELECT id, payload
FROM job_queues
WHERE status = 'pending'
ORDER BY id
LIMIT 1;
~~~

<p>Worker A และ Worker B อาจอ่านเจอ id = 1 ในเวลาใกล้กันมาก เพราะ query นี้ไม่ได้ lock แถวและยังไม่ได้เปลี่ยนสถานะงานทันที ผลคือทั้งคู่หยิบงานเดียวกันไปทำ เช่น ส่งอีเมลซ้ำ, เรียก API ซ้ำ หรือแย่กว่านั้นคือทำธุรกรรมซ้ำ</p>

<p>เราจึงต้องทำให้การ “อ่านงาน” และ “จองงาน” เกิดใน transaction เดียวกัน</p>

<h2 id="section-3">FOR UPDATE ธรรมดา: ถูกต้องแต่รอ lock</h2>

<p>FOR UPDATE เป็น locking read เมื่อ transaction อ่านแถวใดได้ MySQL จะ lock แถวนั้นไว้จนกว่า transaction จะ COMMIT หรือ ROLLBACK</p>

<p>ตัวอย่าง Worker A:</p>

~~~sql
-- Worker A
START TRANSACTION;
SELECT id, payload
FROM job_queues
WHERE status = 'pending'
ORDER BY id
LIMIT 1
FOR UPDATE;
-- result: id = 1
~~~

<p>ถ้า Worker A ยังไม่ commit แล้ว Worker B รัน query เดียวกัน</p>

~~~sql
-- Worker B
START TRANSACTION;
SELECT id, payload
FROM job_queues
WHERE status = 'pending'
ORDER BY id
LIMIT 1
FOR UPDATE;
-- waits for Worker A to commit or rollback
~~~

<p>ข้อดีคือ Worker B จะไม่หยิบงานซ้ำกับ Worker A แต่ข้อเสียคือมันจะรอ lock ที่แถว id = 1 ทั้งที่ id = 2, id = 3, id = 4 ยังว่างอยู่</p>

<p>สำหรับ queue ที่มี worker หลายตัว พฤติกรรมนี้ทำให้ throughput ตก เพราะ worker หลายตัวอาจไปต่อคิวรอแถวเดียวกันแทนที่จะกระจายไปทำงานคนละชิ้น</p>

<h2 id="section-4">NOWAIT: ไม่รอ แต่ให้ error ทันที</h2>

<p>NOWAIT เหมาะเมื่อเราอยาก fail fast ถ้าแถวที่ต้องการถูก lock อยู่</p>

~~~sql
-- Worker B
START TRANSACTION;
SELECT id, payload
FROM job_queues
WHERE status = 'pending'
ORDER BY id
LIMIT 1
FOR UPDATE NOWAIT;
-- ERROR 3572 (HY000): Do not wait for lock.
~~~

<p>ต่างจาก FOR UPDATE ธรรมดา ตรงที่ Worker B ไม่ต้องรอ lock แต่จะได้ error กลับมาทันที แล้วให้ application ตัดสินใจเองว่าจะ retry, backoff หรือไปทำอย่างอื่น</p>

<p>สำหรับ queue pattern ทั่วไป NOWAIT ยังไม่ใช่ตัวที่ดีที่สุด เพราะ worker ต้องการ "หยิบงานอื่นที่ว่างอยู่" มากกว่า "เจอ lock แล้ว error"</p>

<h2 id="section-5">SKIP LOCKED: ข้ามแถวที่ถูก lock แล้วหยิบงานถัดไป</h2>

<p>SKIP LOCKED ทำให้ locking read ไม่ต้องรอแถวที่ถูก transaction อื่น lock อยู่ แต่ข้ามแถวนั้นออกจาก result set แล้วไปพิจารณาแถวถัดไปทันที</p>

~~~sql
-- Worker B
START TRANSACTION;
SELECT id, payload
FROM job_queues
WHERE status = 'pending'
ORDER BY id
LIMIT 1
FOR UPDATE SKIP LOCKED;
-- result: id = 2
~~~

<p>ภาพรวมจะเป็นแบบนี้:</p>

<ul><li>Worker A lock id = 1</li><li>Worker B ใช้ SKIP LOCKED จึงข้าม id = 1 แล้ว lock id = 2</li><li>Worker C ข้าม id = 1 และ id = 2 แล้ว lock id = 3</li></ul>

<p>นี่คือเหตุผลที่ SKIP LOCKED เหมาะกับ queue-like table มากกว่า FOR UPDATE ธรรมดา เพราะ worker หลายตัวสามารถกระจายงานกันทำได้โดยไม่ต้องยืนรอ lock เดียวกัน</p>

<p>สรุปสั้น ๆ</p>

~~~text
+-------------------------+---------------------------+-------------------------------+
| Query                   | When id = 1 is locked     | Good for                      |
+-------------------------+---------------------------+-------------------------------+
| FOR UPDATE              | Waits                     | Strict row update workflow    |
| FOR UPDATE NOWAIT       | Returns error immediately | Fail-fast application logic   |
| FOR UPDATE SKIP LOCKED  | Takes next unlocked row   | Queue workers                 |
+-------------------------+---------------------------+-------------------------------+
~~~

<p>เอกสาร MySQL ระบุไว้ว่า query ที่ skip locked rows อาจให้มุมมองข้อมูลที่ไม่ consistent เพราะบางแถวถูกตัดออกจากผลลัพธ์เพียงเพราะถูก lock อยู่ ดังนั้นมันเหมาะกับ queue-like workload แต่ไม่เหมาะกับงาน transactional ทั่วไปที่ต้องเห็นข้อมูลครบถ้วนเพื่อคำนวณ business rule สำคัญ</p>

<h2 id="section-6">Reserve งานหลัง lock สำเร็จ</h2>

<p>หลัง worker lock งานได้แล้ว ควรเปลี่ยนสถานะเป็น processing ภายใน transaction เดียวกัน เพื่อประกาศว่างานนี้ถูกจองแล้ว</p>

~~~sql
START TRANSACTION;
SELECT id, payload
FROM job_queues
WHERE status = 'pending'
ORDER BY id
LIMIT 1
FOR UPDATE SKIP LOCKED;
UPDATE job_queues
SET status = 'processing',
    attempts = attempts + 1,
    reserved_at = NOW()
WHERE id = 2;
COMMIT;
~~~

<p>หลัง reserve สำเร็จ ข้อมูลจะเปลี่ยนประมาณนี้</p>

~~~text
+----+----------------+------------+----------+---------------------+
| id | job_type       | status     | attempts | reserved_at         |
+----+----------------+------------+----------+---------------------+
|  1 | send_email     | processing |        1 | 2026-06-05 10:00:00 |
|  2 | generate_pdf   | processing |        1 | 2026-06-05 10:00:01 |
|  3 | sync_partner   | pending    |        0 | NULL                |
|  4 | send_sms       | pending    |        0 | NULL                |
+----+----------------+------------+----------+---------------------+
~~~

<p>เรื่อง index สำคัญมากสำหรับ queue pattern แบบนี้ เพราะ query จะรันถี่และมี worker หลายตัวพร้อมกัน ถ้า query หาแถวด้วย index ไม่ดี InnoDB อาจต้อง scan และ lock แถวมากเกินจำเป็น ทำให้เกิด contention สูงจนระบบ queue ช้าลงอย่างเห็นได้ชัด</p>

<p>ก่อนใช้จริงควรตรวจด้วย:</p>

~~~sql
EXPLAIN
SELECT id, payload
FROM job_queues
WHERE status = 'pending'
ORDER BY id
LIMIT 1
FOR UPDATE SKIP LOCKED;
~~~

<p>เป้าหมายคือให้ MySQL ใช้ index ที่ตรงกับเงื่อนไขการ fetch งาน ไม่ใช่ full table scan</p>

<h2 id="section-7">Model ใน Golang + GORM</h2>

<p>ตัวอย่างนี้ใช้ GORM และ map payload เป็น string เพื่อให้โค้ดอ่านง่าย ถ้าระบบจริงต้องการ schema ชัดเจน อาจเปลี่ยนเป็น struct แล้ว serialize เป็น JSON ก่อนบันทึก</p>

~~~go
package queue
import (
	"context"
	"errors"
	"time"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)
type JobQueue struct {
	ID          uint64     `gorm:"primaryKey;autoIncrement"`
	Payload     string     `gorm:"type:json;not null"`
	Status      string     `gorm:"type:varchar(20);not null;default:'pending'"`
	Attempts    int        `gorm:"not null;default:0"`
	MaxAttempts int        `gorm:"not null;default:3"`
	ReservedAt  *time.Time `gorm:"default:null"`
	CompletedAt *time.Time `gorm:"default:null"`
	FailedAt    *time.Time `gorm:"default:null"`
	CreatedAt   time.Time
	UpdatedAt   time.Time
}
~~~

<h2 id="section-8">Fetch งานอย่างปลอดภัยด้วย transaction</h2>

<p>หัวใจของ worker คือการหยิบงานหนึ่งชิ้นแบบ atomic</p>

<ol><li>เริ่ม transaction</li><li>หา job ที่ยัง pending หรือ processing ค้างเกิน timeout</li><li>lock แถวนั้นด้วย FOR UPDATE SKIP LOCKED</li><li>update สถานะเป็น processing</li><li>commit</li></ol>

~~~go
func FetchNextJob(ctx context.Context, db *gorm.DB, timeout time.Duration) (*JobQueue, error) {
	var job JobQueue
	now := time.Now()
	timeoutThreshold := now.Add(-timeout)
	err := db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		err := tx.Clauses(clause.Locking{
			Strength: "UPDATE",
			Options:  "SKIP LOCKED",
		}).
			Where(
				"(status = ? OR (status = ? AND reserved_at < ?)) AND attempts < max_attempts",
				"pending",
				"processing",
				timeoutThreshold,
			).
			Order("id ASC").
			Limit(1).
			First(&job).Error
		if err != nil {
			return err
		}
		job.Status = "processing"
		job.Attempts += 1
		job.ReservedAt = &now
		return tx.Model(&job).Updates(map[string]any{
			"status":      job.Status,
			"attempts":    job.Attempts,
			"reserved_at": job.ReservedAt,
		}).Error
	})
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &job, nil
}
~~~

<p>จุดที่ควรสังเกต</p>

<ul><li>ต้องใช้ transaction เพราะ lock จาก FOR UPDATE มีความหมายภายใน transaction</li><li>SKIP LOCKED ช่วยให้ worker ตัวอื่นไม่ต้องรอแถวที่ถูก lock อยู่</li><li>งานที่ processing นานเกิน timeout จะถูกหยิบกลับมาทำใหม่ได้</li><li>attempts &lt; max_attempts ป้องกันงานเสียไม่ให้วน retry ไม่รู้จบ</li></ul>

<h2 id="section-9">Mark งานว่าเสร็จหรือล้มเหลว</h2>

<p>เมื่อ business logic ทำงานเสร็จแล้ว ให้ update สถานะของ job แยกออกมาชัดเจน</p>

~~~go
func CompleteJob(ctx context.Context, db *gorm.DB, jobID uint64) error {
	now := time.Now()
	return db.WithContext(ctx).
		Model(&JobQueue{}).
		Where("id = ? AND status = ?", jobID, "processing").
		Updates(map[string]any{
			"status":       "completed",
			"completed_at": now,
		}).Error
}
func FailJob(ctx context.Context, db *gorm.DB, jobID uint64) error {
	now := time.Now()
	return db.WithContext(ctx).
		Model(&JobQueue{}).
		Where("id = ? AND status = ?", jobID, "processing").
		Updates(map[string]any{
			"status":    "failed",
			"failed_at": now,
		}).Error
}
~~~

<p>ถ้าต้องการให้ job ที่ fail retry ได้ ควรแยก policy ให้ชัด เช่น:</p>

<ul><li>ถ้า error เป็น temporary error ให้เปลี่ยนกลับเป็น pending</li><li>ถ้า attempts &gt;= max_attempts ให้ mark เป็น failed</li><li>ถ้า error เป็น permanent error ให้ mark เป็น failed ทันที</li></ul>

<h2 id="section-10">Worker loop</h2>

<p>ตัวอย่าง worker แบบง่าย</p>

~~~go
func StartWorker(ctx context.Context, db *gorm.DB, workerID int) {
	const jobTimeout = 5 * time.Minute
	for {
		select {
		case <-ctx.Done():
			return
		default:
		}
		job, err := FetchNextJob(ctx, db, jobTimeout)
		if err != nil {
			// production จริงควร log err พร้อม workerID
			time.Sleep(2 * time.Second)
			continue
		}
		if job == nil {
			time.Sleep(1 * time.Second)
			continue
		}
		if err := processPayload(ctx, job.Payload); err != nil {
			_ = FailJob(ctx, db, job.ID)
			continue
		}
		_ = CompleteJob(ctx, db, job.ID)
	}
}
func processPayload(ctx context.Context, payload string) error {
	// ทำ business logic จริง เช่น call API, ส่งอีเมล หรือสร้างไฟล์
	time.Sleep(500 * time.Millisecond)
	return nil
}
~~~

<p>ใน production ควรเพิ่ม structured logging, metric, tracing และ graceful shutdown ให้ worker หยุดรับงานใหม่ แต่ปล่อยงานที่กำลังทำอยู่ให้จบก่อน</p>

<h2 id="section-11">ข้อดีของการใช้ MySQL เป็น queue</h2>

<h3 id="section-12">1. ลด infrastructure overhead</h3>

<p>ถ้าระบบใช้ MySQL อยู่แล้ว การเริ่มจาก database queue ช่วยลดจำนวน service ที่ต้อง deploy, monitor, backup และ secure</p>

<h3 id="section-13">2. ใช้ transaction เดียวกับ business data ได้</h3>

<p>ตัวอย่างเช่น สร้าง order แล้ว enqueue job สำหรับส่งอีเมลยืนยันใน transaction เดียวกันได้ ถ้า order insert ไม่สำเร็จ job ก็ไม่ถูกสร้างตามไปด้วย</p>

~~~sql
START TRANSACTION;
INSERT INTO orders (...) VALUES (...);
INSERT INTO job_queues (payload, status)
VALUES (JSON_OBJECT('type', 'send_order_email', 'order_id', LAST_INSERT_ID()), 'pending');
COMMIT;
~~~

<p>นี่เป็นข้อดีที่ message broker แยกตัวมักต้องแก้ด้วย outbox pattern หรือกลไกเสริมอื่น</p>

<h3 id="section-14">3. Query และ debug ง่าย</h3>

<p>ทีมสามารถ inspect queue ด้วย SQL ตรง ๆ ได้ เช่น ดูจำนวน pending job, failed job, retry count หรือ job ที่ค้าง processing นานผิดปกติ</p>

<h2 id="section-15">ข้อจำกัดที่ต้องรับรู้ก่อนใช้จริง</h2>

<h3 id="section-16">1. ไม่ใช่ replacement ของ message broker ทุกกรณี</h3>

<p>ถ้าระบบต้องรองรับ throughput สูงมาก, fan-out ซับซ้อน, delayed queue จำนวนมาก, priority queue หลายระดับ หรือ event streaming ระยะยาว เครื่องมือเฉพาะทางยังเหมาะกว่า</p>

<h3 id="section-17">2. ต้องดูแลตารางไม่ให้โตไม่จำกัด</h3>

<p>queue table ที่มี insert/update ตลอดเวลาจะโตเร็ว ควรมี policy สำหรับ archive หรือ purge job ที่ completed/failed แล้ว เช่น เก็บ 7-30 วันตาม requirement ของระบบ</p>

<h3 id="section-18">3. ต้องออกแบบ retry ให้ idempotent</h3>

<p>เมื่อมี timeout และ retry แปลว่างานชิ้นเดียวกันอาจถูกทำมากกว่าหนึ่งครั้งได้ในบางสถานการณ์ เช่น worker ทำงานสำเร็จแล้วตายก่อน update completed</p>

<p>ดังนั้น business logic ที่อยู่หลัง queue ควรถูกออกแบบให้ idempotent เช่น</p>

<ul><li>ส่งอีเมลโดยมี unique event id</li><li>ตัดเงินโดยมี idempotency key</li><li>generate report โดยเขียนทับ path เดิมอย่างควบคุมได้</li></ul>

<h3 id="section-19">4. SKIP LOCKED ไม่เหมาะกับงาน transactional ทั่วไป</h3>

<p>MySQL ระบุว่า query ที่ skip locked rows จะคืนมุมมองข้อมูลที่ไม่ consistent เพราะบางแถวถูกตัดออกจากผลลัพธ์เพียงเพราะถูก lock อยู่ จึงเหมาะกับ queue-like workload แต่ไม่เหมาะกับงานที่ต้องการอ่านข้อมูลครบถ้วนเพื่อคำนวณ business rule สำคัญ</p>

<p>นอกจากนี้ NOWAIT และ SKIP LOCKED ยังไม่เหมาะกับ statement-based replication ควรตรวจรูปแบบ replication/binlog ของระบบก่อนใช้งานจริง</p>

<h2 id="section-20">Checklist ก่อนขึ้น production</h2>

<ul><li>ใช้ MySQL 8 และ InnoDB</li><li>query fetch job มี index รองรับและผ่าน EXPLAIN</li><li>worker fetch job ภายใน transaction เสมอ</li><li>มี timeout สำหรับ job ที่ค้าง processing</li><li>มี retry limit ผ่าน attempts และ max_attempts</li><li>business logic รองรับ idempotency</li><li>มี metric สำหรับ pending, processing, failed, retry count และ processing latency</li><li>มี archive/purge policy สำหรับ job เก่า</li><li>ตรวจ replication mode และ caveat ของ SKIP LOCKED</li></ul>

<h2 id="section-21">สรุป</h2>

<p>FOR UPDATE SKIP LOCKED ทำให้ MySQL 8 กลายเป็นตัวเลือกที่น่าสนใจสำหรับทำ queue ในระบบขนาดเล็กถึงกลาง โดยเฉพาะทีมที่มี MySQL อยู่แล้วและยังไม่อยากเพิ่ม message broker ใหม่</p>

<p>ข้อดีของมันคือเรียบง่าย ใช้ transaction ร่วมกับ business data ได้ และ scale worker หลายตัวพร้อมกันได้ดีกว่า FOR UPDATE แบบเดิมที่ต้องรอ lock</p>

<p>แต่การใช้ MySQL เป็น queue ไม่ใช่เรื่องกด feature แล้วจบ ต้องออกแบบ schema, index, retry, timeout, idempotency และ purge policy ให้ครบตั้งแต่แรก ถ้าทำครบ SKIP LOCKED จะเป็น pattern ที่เรียบง่ายและ practical มากสำหรับ production workload หลายประเภท</p>

<h2 id="section-22">References</h2>

<ul><li><a href="https://dev.mysql.com/doc/refman/8.0/en/select.html">MySQL 8.0 Reference Manual: SELECT Statement</a></li><li><a href="https://dev.mysql.com/doc/refman/8.4/en/innodb-locking-reads.html">MySQL Reference Manual: Locking Reads</a></li><li><a href="https://shopify.engineering/scaling-inventory-reservations">https://shopify.engineering/scaling-inventory-reservations</a></li></ul>
