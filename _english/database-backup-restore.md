---
redirect_from: /en/blog/database-backup-restore/
title: "Database cleanup, backups and restores"
description: "How to choose a backup and decide whether to use DELETE, TRUNCATE or DROP in a maintenance window."
---

<details class="contents">
  <summary>Contents</summary>
  <ul>
    <li><a href="#section-1">Choosing a backup you can restore</a></li>
    <li><a href="#section-2">Choosing what to remove</a></li>
    <li><a href="#section-6">Before the maintenance window</a></li>
  </ul>
</details>

Over time, tables grow, storage bills climb and old rows can slow down everyday queries. Before deciding what to remove, I want to know where the space went. Here’s the query I use to look at table sizes in MySQL or MariaDB.

~~~sql
SELECT
    table_schema AS database_name,
    table_name,
    ROUND((data_length + index_length) / 1024 / 1024, 2) AS size_mb
FROM information_schema.tables
WHERE table_schema = 'ecom_app' -- replace_with_your_database_name
ORDER BY size_mb DESC;
~~~

A sample result shows which tables deserve a closer look.

~~~text
database_name|table_name                                 | size_mb |
-------------+-------------------------------------------+---------+
ecom_app     |orders                                     | 38250.45|
ecom_app     |customers                                  | 17123.12|
ecom_app     |product_catalog                            |  6980.67|
ecom_app     |cart_sessions                              |  5890.23|
ecom_app     |users                                      |  3765.10|
ecom_app     |order_history                              |  2654.88|
ecom_app     |invoices                                   |  1482.34|
ecom_app     |payment_transactions                       |  1455.79|
ecom_app     |shipment_tracking                          |  1179.66|
ecom_app     |promo_codes                                |  1162.42|
ecom_app     |loyalty_points_history                     |  1148.11|
ecom_app     |order_items                                |  1119.74|
~~~

<h2 id="section-1">Choosing a backup you can restore</h2>

If an operation goes wrong, how much data do you need to bring back, and how quickly? Decide that before opening the maintenance window.

**Logical backups** export schema and data as statements. They work well when the unit of recovery is a particular table. Here’s a dump of the orders table followed by the matching restore command. Test the restore in a separate environment.

~~~shell
mysqldump -u user -p ecom_app orders > orders_backup_20250921.sql
~~~

~~~shell
mysql -u user -p ecom_app < orders_backup_20250921.sql
~~~

**Physical backups** copy the database files using an approach appropriate to the engine. They can save time on large restores but are more closely tied to the database environment. **Snapshots** capture the state of a storage volume. Coordinate the snapshot with the database so the copy is consistent.

For small maintenance tasks you might also copy rows into a separate table.

~~~sql
-- สร้างตาราง backup จากโครงสร้าง + ข้อมูลทั้งหมด
CREATE TABLE orders_backup AS
SELECT * FROM orders;

-- หรือ backup เฉพาะข้อมูลที่ตรงเงื่อนไข
CREATE TABLE orders_backup_2025 AS
SELECT * FROM orders WHERE created_at < '2025-01-01';
~~~

That copy takes space and shares a failure domain with the source. Losing the database can take both copies with it. Think through the recovery options using this diagram.

<figure><a href="/assets/blog/database-backup-restore/01.png"><img alt="Choosing between a logical dump, a physical backup and a storage snapshot" decoding="async" height="864" loading="lazy" src="/assets/blog/database-backup-restore/01.png" width="1000"/></a><figcaption>Choosing between a logical dump, a physical backup and a storage snapshot</figcaption></figure>
~~~mermaid
---
config:
  layout: dagre
  theme: dark
  look: handDrawn
---
flowchart TD
    A[ก่อนลบข้อมูล] --> B{ขนาด / ความสำคัญของ DB?}
    B -->|ตารางเล็กๆ| C[ใช้ Logical Backup<br/>mysqldump, pg_dump]
    B -->|DB ใหญ่| D[ใช้ Physical Backup<br/>เช่น Percona XtraBackup]
    B -->|VM/Cloud| E[ใช้ Snapshot<br/>Rollback ได้ทั้งระบบ]

    C --> F[สามารถ Restore กลับมาได้<br/>เลือกเฉพาะตาราง]
    D --> F
    E --> F
~~~

<h2 id="section-2">Choosing what to remove</h2>

The important question is what must remain after the operation. The examples use a disposable orders table.

<h3 id="section-3">DELETE for selected rows</h3>

A predicate can remove old orders while leaving recent orders in place. Check which rows match first. In a transactional engine the change may be rolled back before commit. Removing an order does not normally rewind the next automatically generated ID.

~~~sql
DELETE FROM orders WHERE created_at < '2025-01-01';
~~~

<h3 id="section-4">TRUNCATE for all rows</h3>

When every row can go but the table needs to remain, truncation can be much faster. Check foreign keys, identity values and the engine’s transaction behavior first. In MySQL this operation causes an implicit commit.

~~~sql
TRUNCATE TABLE orders;
~~~

<h3 id="section-5">DROP for the table itself</h3>

Dropping a table also removes its definition. Check what still depends on it and make sure the restore plan covers the schema as well as the data.

~~~sql
DROP TABLE orders;
~~~

<figure><a href="/assets/blog/database-backup-restore/02.png"><img alt="Choosing a cleanup operation based on what should remain" decoding="async" height="658" loading="lazy" src="/assets/blog/database-backup-restore/02.png" width="1024"/></a><figcaption>Choosing a cleanup operation based on what should remain</figcaption></figure>
~~~mermaid
---
config:
  theme: dark
  look: handDrawn
---
flowchart TD
    A[ต้องการลบข้อมูลหรือตาราง?] -->|ลบเฉพาะข้อมูล| B[ต้องการลบทั้งหมดหรือบางส่วน?]
    A -->|ลบทั้งตาราง| D[ใช้ DROP TABLE]

    B -->|ลบเฉพาะบางส่วน WHERE| C[ใช้ DELETE]
    B -->|ล้างข้อมูลทั้งหมด แต่ยังคงโครงสร้าง| E[ใช้ TRUNCATE]

    C --> F[Trigger & FK Constraint ทำงาน<br/>Auto Increment ไม่ reset]
    E --> G[เร็วมาก, รีเซ็ต Auto Increment<br/>Trigger อาจไม่ทำงาน]
    D --> H[ตารางหายถาวร<br/>ต้องสร้างใหม่ก่อนใช้งาน]
~~~

<h2 id="section-6">Before the maintenance window</h2>

Confirm the table size and retention requirements. Test the recovery path, check the rows and dependencies, then choose the narrowest operation that does the job. Verify the result before putting the service back into normal use.
