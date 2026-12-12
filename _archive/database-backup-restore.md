---
title: "คู่มือ Database Data Management: Backup & Restore และการลบข้อมูลด้วย DELETE, TRUNCATE, DROP"
original_date: "2025-09-25"
original_url: "https://medium.com/@napatrc/database-data-management-backup-restore-%E0%B9%81%E0%B8%A5%E0%B8%B0%E0%B8%81%E0%B8%B2%E0%B8%A3%E0%B8%A5%E0%B8%9A%E0%B8%82%E0%B9%89%E0%B8%AD%E0%B8%A1%E0%B8%B9%E0%B8%A5%E0%B8%94%E0%B9%89%E0%B8%A7%E0%B8%A2-delete-truncate-drop-9a57c0eff463"
subject: "Databases"
topics: "Database"
description: "วางแผนสำรองและคืนค่าฐานข้อมูลก่อนเลือกใช้ DELETE, TRUNCATE หรือ DROP"
image: "/assets/blog/database-backup-restore/01.png"
preview: "/assets/blog/database-backup-restore/preview.webp"
---

<details class="contents">
  <summary>สารบัญ</summary>
  <ul>
    <li><a href="#section-1">Backup &amp; Restore</a></li>
    <li><a href="#section-2">TRUNCATE, DELETE และ DROP</a></li>
    <li><a href="#section-6">สรุป</a></li>
  </ul>
</details>

<p>ในการดูแลระบบฐานข้อมูล (Database Maintenance) ทั่ว ๆ ไปเช่น <strong>MySQL/MariaDB, PostgreSQL, SQL Server, Oracle</strong> เมื่อเวลาผ่านไปนาน ๆ สิ่งหนึ่งที่ผู้ดูแลระบบหรือ Developer ต้องเจอคือ <strong>ขนาดของฐานข้อมูลโตขึ้นเรื่อย ๆ</strong> บางทีข้อมูลที่ไม่จำเป็นก็ยังถูกเก็บเอาไว้ ทำให้กินพื้นที่ disk เปลืองค่าใช้จ่าย และกระทบ performance ของระบบได้</p>

<p>ก่อนที่เราจะ “เคลียร์” ข้อมูล สิ่งแรกที่ควรทำคือ <strong>สำรวจว่าตารางใดใช้พื้นที่มากที่สุด</strong> ตัวอย่างใน MySQL/MariaDB สามารถใช้คำสั่งนี้เพื่อตรวจสอบได้</p>

~~~sql
SELECT
    table_schema AS database_name,
    table_name,
    ROUND((data_length + index_length) / 1024 / 1024, 2) AS size_mb
FROM information_schema.tables
WHERE table_schema = 'ecom_app' -- replace_with_your_database_name
ORDER BY size_mb DESC;
~~~

<p>ตัวอย่างผลลัพธ์ก็จะได้ประมาณนี้</p>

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

<p>เมื่อรู้แล้วว่าตารางไหนใช้พื้นที่มากผิดปกติ ก่อนที่จะไปดูเรื่องวิธีการลบข้อมูลเรามาดูเรื่อง <strong>Backup &amp; Restore</strong> กันก่อน</p>

<h2 id="section-1">Backup &amp; Restore</h2>

<p>ไม่ว่าเราจะเลือกใช้ DELETE, TRUNCATE หรือ DROP สิ่งที่เหมือนกันคือ <strong>ข้อมูลจะหายไปทันที</strong> และในหลาย ๆ กรณี <strong>ไม่สามารถ rollback ได้</strong> โดยเฉพาะถ้าเป็น production database การ <strong>Backup</strong> คือด่านแรกที่ห้ามข้าม 🚨</p>

<p>ตัวอย่างวิธีการ Backup</p>

<ol><li><strong>Logical Backup &amp; Restore</strong></li></ol>

<ul><li>ใช้เครื่องมืออย่าง mysqldump (MySQL/MariaDB), pg_dump (PostgreSQL), expdp (Oracle)</li><li>ได้ไฟล์ .sql ที่นำไป import กลับมาได้</li><li>เหมาะกับ backup รายตาราง หรือ schema</li></ul>

<p>ตัวอย่างการ Backup (MySQL)</p>

~~~shell
mysqldump -u user -p ecom_app orders > orders_backup_20250921.sql
~~~

<p>ตัวอย่างการ Restore (MySQL)</p>

~~~shell
mysql -u user -p ecom_app < orders_backup_20250921.sql
~~~

<p>ข้อดีของวิธีนี้คือ ✅ ยืดหยุ่น เลือก restore บางตารางได้ แต่ ❌ ความเร็วของการทำงานอาจจะไม่ได้เร็วที่สุด</p>

<p><strong>2. Physical Backup &amp; Restore</strong></p>

<ul><li>✅ copy ไฟล์ data และ log โดยตรงจาก disk</li><li>✅ ทำงานเร็ว เหมาะกับ database ขนาดใหญ่</li><li>❌ ต้องหยุด database service ก่อน</li><li>⚠️ ต้องใช้สิทธิ์ระดับ system และมักพ่วงกับเครื่องมือเฉพาะ เช่น Percona XtraBackup</li></ul>

<p><strong>3. Snapshot: Storage-level Backup &amp; Restore</strong></p>

<ul><li>ใช้ snapshot ของ VM หรือ Cloud provider</li><li>ทำงานเร็ว เหมาะกับการ rollback ระบบทั้งก้อน granular น้อย (เช่น restore ได้ทั้ง VM ไม่ใช่เฉพาะตาราง)</li><li>ใช้ได้ดีก่อนทำ maintenance ที่เสี่ยง</li><li>สามารถกด revert snapshot ได้ง่าย → ระบบกลับไปสภาพเดิมทั้งก้อน</li><li>❌ เปลืองทรัพยากร / ค่าใช้จ่ายในการ snapshot</li></ul>

<p><strong>4.</strong> <strong>Create Table Backup</strong> <br/>คือการ copy ข้อมูลจากตารางจริงไปไว้ในตาราง backup ใหม่ด้วย SQL commands</p>

~~~sql
-- สร้างตาราง backup จากโครงสร้าง + ข้อมูลทั้งหมด
CREATE TABLE orders_backup AS
SELECT * FROM orders;

-- หรือ backup เฉพาะข้อมูลที่ตรงเงื่อนไข
CREATE TABLE orders_backup_2025 AS
SELECT * FROM orders WHERE created_at < '2025-01-01';
~~~

<p>ข้อดีของวิธีนี้คือ ง่าย เร็ว ไม่ต้องใช้ external tool ใดๆ ไม่ต้องยุ่งกับไฟล์ .sql แต่มีข้อควรระวังหลายเรื่องเช่น</p>

<ul><li>❌ เปลืองพื้นที่ database 2 เท่า</li><li>❌ <strong>ไม่ใช่ real backup</strong> ถ้า DB พังข้อมูล backup ก็หายทั้งหมด</li><li>❌ ไม่มี point-in-time recovery</li><li>❌ <strong>Performance impact</strong> → การ CREATE TABLE ... AS SELECT หรือ INSERT INTO backup_table SELECT ... อาจใช้เวลานานและ lock table ได้ ไม่เหมาะกับข้อมูลจำนวนมาก ควรแบ่ง chunk ค่อยๆทำ</li></ul>

<p>วิธีนี้เหมาะกับ <strong>short-term backup</strong> ในการ maintenance ข้อมูลเล็ก ๆ หรือ test/dev เท่านั้น <strong>ไม่ควรใช้</strong>วิธีนี้เป็นทางเลือกแรกเพราะเกิดปัญหาได้หลายจุด หากจะนำไปใช้จริงต้องตรวจสอบข้อมูลและขั้นตอนการ backup อย่างละเอียด</p>

<p>👉 แนวทางเลือกใช้งาน</p>

<ul><li>ถ้าแค่จะลบตารางเล็ก ๆ → Logical Backup</li><li>ถ้าจะเคลียร์ข้อมูลขนาดใหญ่ → Physical หรือ Snapshot</li></ul>

<figure><a href="/assets/blog/database-backup-restore/01.png"><img alt="แผนผังการเลือกวิธีสำรองข้อมูลแบบ logical, physical หรือ snapshot" decoding="async" height="864" loading="lazy" src="/assets/blog/database-backup-restore/01.png" width="1000"/></a><figcaption>Diagram: Backup &amp; Restore Flow</figcaption></figure>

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

<h2 id="section-2">TRUNCATE, DELETE และ DROP</h2>

<h3 id="section-3">1. DELETE — ลบข้อมูลแบบเลือกได้</h3>

<p>DELETE ใช้สำหรับ <strong>ลบแถว (row) ของข้อมูลออกจากตาราง</strong> โดยสามารถใส่เงื่อนไข WHERE เพื่อเลือกเฉพาะข้อมูลที่ต้องการได้ เช่น</p>

~~~sql
DELETE FROM orders WHERE created_at < '2025-01-01';
~~~

<ul><li>✅ เลือกลบเฉพาะข้อมูลที่ต้องการได้ด้วย WHERE</li><li>✅ Trigger และ Foreign Key Constraint จะทำงานตามปกติ (ขึ้นกับ DB)</li><li>❌ ช้าถ้าข้อมูลเยอะมาก เพราะลบทีละแถว</li><li>⚠️ ถ้าไม่ใส่ WHERE จะลบทั้งตาราง แต่ยังคงโครงสร้างอยู่</li><li>⚠️ ไม่ได้รีเซ็ตค่า Auto Increment</li><li>⚠️ ต้องพิจารณาผลกระทบจากการลบข้อมูลบางส่วนให้ดีว่ามีผลกระทบกับข้อมูลที่เกี่ยวข้องอะไรบ้าง</li></ul>

<p>🔎 ตัวอย่าง <strong>Trigger</strong></p>

<p>ถ้ามีการตั้งค่า trigger AFTER DELETE สำหรับใช้ลบ record ใน order_items ทุกครั้งที่มีการลบใน orders → เมื่อใช้ DELETE trigger ดังกล่าวก็จะทำงาน</p>

<p>🔎 ตัวอย่าง <strong>Foreign Key Constraint</strong></p>

<p>ถ้ามี foreign key order_items.order_id อ้างอิง orders.id และใช้ ON DELETE CASCADE → เมื่อเราลบ row ใน orders ข้อมูลใน order_items ที่เกี่ยวข้องจะถูกลบอัตโนมัติ</p>

<p>🔎 ตัวอย่าง Auto Increment</p>

<ul><li>สมมติว่า orders.id เป็น Auto Increment มีข้อมูล id ในระบบคือ 1, 2, 3, 4, 5</li><li>เมื่อเราลบ id = 5 → Auto Increment จะไม่ย้อนกลับ ค่าถัดไปยังคงเป็น 6 ดังนั้นเมื่อเราเพิ่มข้อมูลเข้าไปอีกก็<strong>จะเกิด “ช่องว่าง” (gap)</strong> ระหว่างเลขที่ถูกลบกับเลขใหม่ → 1, 2, 3, 4, 6</li></ul>

<p>เรื่องตัวเลข Auto Increment นี้ส่วนใหญ่มักจะไปพบปัญหาเวลา copy ข้อมูลมาใส่ตารางแล้วไม่ได้วางแผนตั้งค่า ALTER เลขใหม่ให้เรียบร้อยมากกว่าเคสของการลบข้อมูล อย่างไรก็ตาม<strong>โดยทั่วไปเราควรออกแบบระบบให้รองรับการเกิด gap ได้ </strong>หาก business ต้องการเลขที่ต่อเนื่องให้ไปออกแบบ sequence เองแยกออกไปเลย</p>

<h3 id="section-4">2. TRUNCATE — ล้างข้อมูลทั้งตารางแบบเร็วมาก</h3>

<p>TRUNCATE ใช้เพื่อล้างข้อมูล <strong>ทั้งตาราง</strong> ออกทั้งหมดในคราวเดียว แต่ยัง <strong>คงโครงสร้างตารางอยู่</strong> เช่น</p>

~~~sql
TRUNCATE TABLE orders;
~~~

<ul><li>✅ ทำงานเร็วกว่า DELETE (เพราะไม่ลบทีละแถว แต่รีเซ็ตตารางใหม่เลย)</li><li>✅ รีเซ็ตค่า Auto Increment กลับไปเริ่มต้น</li><li>❌ ไม่สามารถใส่เงื่อนไข WHERE ได้ ต้องลบทั้งตารางเท่านั้น</li><li>⚠️ Trigger อาจไม่ทำงาน (แล้วแต่ DB engine)</li></ul>

<h3 id="section-5">3. DROP — ลบทั้งตารางออกจากฐานข้อมูล</h3>

<p>DROP ใช้สำหรับลบ <strong>ทั้งตารางและโครงสร้าง</strong> ออกจากฐานข้อมูล เช่น</p>

~~~sql
DROP TABLE orders;
~~~

<ul><li>✅ เคลียร์พื้นที่ได้มากที่สุด เพราะตารางหายไปเลย</li><li>❌ ไม่สามารถ SELECT หรือ INSERT ได้อีก ต้องสร้างตารางใหม่ก่อน</li><li>⚠️ ข้อมูลหายถาวร ไม่สามารถ rollback ได้ (ถ้าไม่ได้ใช้ transaction หรือ backup ไว้)</li></ul>

<figure><a href="/assets/blog/database-backup-restore/02.png"><img alt="แผนผังตัดสินใจเลือกระหว่าง DELETE, TRUNCATE และ DROP" decoding="async" height="658" loading="lazy" src="/assets/blog/database-backup-restore/02.png" width="1024"/></a><figcaption>Diagram: Decision Tree เลือกใช้ DELETE, TRUNCATE, DROP</figcaption></figure>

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

<h2 id="section-6">สรุป</h2>

<p>เวลาจะเคลียร์ข้อมูลในฐานข้อมูล ให้ถามตัวเองก่อนว่า <strong>ต้องการลบ “ข้อมูล” หรือ “ตาราง” กันแน่</strong></p>

<ul><li>ถ้าต้องการลบข้อมูลบางส่วน → ใช้ DELETE</li><li>ถ้าต้องการล้างทั้งตาราง แต่ยังต้องใช้อีก → ใช้ TRUNCATE</li><li>ถ้าไม่ต้องการตารางนั้นอีกแล้ว → ใช้ DROP</li></ul>

<p>ที่สำคัญที่สุดก่อนทำการลบข้อมูลคือเราต้อง <strong>วางแผน / ตรวจสอบผลกระทบของข้อมูลที่จะหายไป / สื่อสารให้ผู้เกี่ยวข้องทราบ / เตรียมการ Backup, Restore Scripts </strong>ให้เรียบร้อย รวมถึงคิดไว้เสมอว่าในงานจริงปัญหาที่หนักที่สุดไม่ใช่การ “ลบช้า” แต่คือ “ลบผิด” 💥💥</p>
