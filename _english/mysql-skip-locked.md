---
redirect_from: /en/blog/mysql-skip-locked/
title: "Building a job queue with MySQL 8 and SKIP LOCKED"
description: "Coordinate concurrent workers with InnoDB locking reads, short transactions, retries and a Go worker using GORM."
---

<details class="contents">
  <summary>Contents</summary>
  <ul>
    <li><a href="#section-1">Start with the job table</a></li>
    <li><a href="#section-2">Why a plain SELECT falls short</a></li>
    <li><a href="#section-3">FOR UPDATE can make the second worker wait</a></li>
    <li><a href="#section-4">NOWAIT returns an error immediately</a></li>
    <li><a href="#section-5">SKIP LOCKED moves on to another row</a></li>
    <li><a href="#section-6">Reserve the job in a short transaction</a></li>
    <li><a href="#section-7">Model the queue in Go</a></li>
    <li><a href="#section-8">Fetch one available job</a></li>
    <li><a href="#section-9">Record success or failure</a></li>
    <li><a href="#section-10">Run the worker</a></li>
    <li><a href="#section-11">When a database queue is a good fit</a></li>
    <li><a href="#section-15">Limits to plan for</a></li>
    <li><a href="#section-20">Production checklist</a></li>
    <li><a href="#section-21">What matters in practice</a></li>
    <li><a href="#section-22">References</a></li>
  </ul>
</details>

Two workers wake up at the same time. Both want the oldest pending job. How can we let the second worker pick up another job while the first one is busy?

~~~sql
SELECT ... FOR UPDATE SKIP LOCKED
~~~

<figure><a href="/assets/blog/mysql-skip-locked/01.png"><img alt="Three MySQL workers reserving different rows with SKIP LOCKED" decoding="async" height="576" loading="lazy" src="/assets/blog/mysql-skip-locked/01.png" width="1024"/></a></figure>

<h2 id="section-1">Start with the job table</h2>

Each row holds a payload and a status. The attempt count limits retries, while the reservation time lets us find work left behind by a stopped worker. Pay attention to the indexes used when looking for pending jobs.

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

Insert some test jobs and inspect their initial state.

~~~sql
INSERT INTO job_queues (id, payload, status, attempts, max_attempts, reserved_at) VALUES
  (1, JSON_OBJECT('type', 'send_email', 'user_id', 101), 'pending', 0, 3, NULL),
  (2, JSON_OBJECT('type', 'generate_pdf', 'order_id', 9001), 'pending', 0, 3, NULL),
  (3, JSON_OBJECT('type', 'sync_partner', 'order_id', 9002), 'pending', 0, 3, NULL),
  (4, JSON_OBJECT('type', 'send_sms', 'user_id', 102), 'pending', 0, 3, NULL);
~~~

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

<h2 id="section-2">Why a plain SELECT falls short</h2>

Both workers can see the same pending row before either updates it. If the job sends a notification, the customer may get two copies.

~~~sql
SELECT id, payload
FROM job_queues
WHERE status = 'pending'
ORDER BY id
LIMIT 1;
~~~

<h2 id="section-3">FOR UPDATE can make the second worker wait</h2>

Try these statements in separate sessions. Leave the first transaction open while the second session requests the same row.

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

<h2 id="section-4">NOWAIT returns an error immediately</h2>

The second worker avoids the wait, but the application has to handle the error even when other work is available.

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

<h2 id="section-5">SKIP LOCKED moves on to another row</h2>

A worker can skip the reserved row and claim the next available one. That means processing order can diverge from strict FIFO order.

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

~~~text
+-------------------------+---------------------------+-------------------------------+
| Query                   | When id = 1 is locked     | Good for                      |
+-------------------------+---------------------------+-------------------------------+
| FOR UPDATE              | Waits                     | Strict row update workflow    |
| FOR UPDATE NOWAIT       | Returns error immediately | Fail-fast application logic   |
| FOR UPDATE SKIP LOCKED  | Takes next unlocked row   | Queue workers                 |
+-------------------------+---------------------------+-------------------------------+
~~~

<h2 id="section-6">Reserve the job in a short transaction</h2>

Select the row, mark it as processing, increment the attempt counter and record the reservation time. Commit before doing the slow work. The row lock lasts for the transaction, while the saved status tells workers what is happening after commit.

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

Check the execution plan on a representative table. A broad scan can turn a small reservation into a source of contention.

~~~sql
EXPLAIN
SELECT id, payload
FROM job_queues
WHERE status = 'pending'
ORDER BY id
LIMIT 1
FOR UPDATE SKIP LOCKED;
~~~

<h2 id="section-7">Model the queue in Go</h2>

Here is the GORM model used in the example.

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

<h2 id="section-8">Fetch one available job</h2>

The query also considers processing jobs whose reservation has timed out, subject to the attempt limit. A worker that finds nothing returns an empty result and can wait before polling again.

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

<h2 id="section-9">Record success or failure</h2>

A successful job moves to the completed state. A failed one may be retried until the attempt limit is reached.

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

<h2 id="section-10">Run the worker</h2>

Separate reservation from execution so that slow external calls do not hold a transaction open.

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

<h2 id="section-11">When a database queue is a good fit</h2>

<h3 id="section-12">Less infrastructure</h3>

A team that already runs MySQL can get a modest queue working with familiar tools.

<h3 id="section-13">One transaction for business data and jobs</h3>

An order and its follow-up task can be inserted together. If one insert fails, the transaction can roll back both changes.

~~~sql
START TRANSACTION;
INSERT INTO orders (...) VALUES (...);
INSERT INTO job_queues (payload, status)
VALUES (JSON_OBJECT('type', 'send_order_email', 'order_id', LAST_INSERT_ID()), 'pending');
COMMIT;
~~~

<h3 id="section-14">Straightforward inspection</h3>

A SQL query can show pending work, repeated failures and unusually old reservations.

<h2 id="section-15">Limits to plan for</h2>

<h3 id="section-16">Delivery and throughput requirements</h3>

High fan-out, long replay histories or sustained heavy traffic may justify a dedicated message broker.

<h3 id="section-17">Table growth</h3>

Decide when completed and failed jobs can be archived or removed. Keep the active queue small enough to query efficiently.

<h3 id="section-18">Idempotent retries</h3>

A worker can finish an external action and stop before recording success. A retry must be able to handle an action that has already happened.

<h3 id="section-19">Skipped rows change the view</h3>

A locking read that skips busy rows is useful for independent jobs. Use a consistent view for queries that must account for every row.

<h2 id="section-20">Production checklist</h2>

Check InnoDB, indexes and the query plan. Exercise concurrent reservations, worker crashes, retries and timeouts. Monitor queue depth, age, failed attempts and cleanup.

<h2 id="section-21">What matters in practice</h2>

The lock solves one specific problem at reservation time. The rest of the queue depends on its state transitions and how the application recovers after a worker stops.

<h2 id="section-22">References</h2>

- [MySQL SELECT syntax](https://dev.mysql.com/doc/refman/8.0/en/select.html)
- [InnoDB locking reads](https://dev.mysql.com/doc/refman/8.4/en/innodb-locking-reads.html)
- [Shopify Engineering on inventory reservations](https://shopify.engineering/scaling-inventory-reservations)
