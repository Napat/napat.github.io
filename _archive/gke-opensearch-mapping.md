---
title: "GKE Cloud Logging To OpenSearch Mapping (Text vs Object vs Flattened)"
original_date: "2026-04-22"
original_url: "https://medium.com/@napatrc/gke-cloud-logging-to-opensearch-mapping-text-vs-object-vs-flattened-eee269fd3f2a"
subject: "GKE · OpenSearch"
topics: "GKE,OpenSearch"
description: "ตั้งค่า OpenSearch ให้รองรับ log จาก GKE เปรียบเทียบ Text, Object และ Flattened พร้อมตัวอย่าง query"
image: "/assets/blog/gke-opensearch-mapping/01.png"
preview: "/assets/blog/gke-opensearch-mapping/preview.webp"
---

<details class="contents">
  <summary>สารบัญ</summary>
  <ul>
    <li><a href="#section-1">🏗️ 1. สถาปัตยกรรม Log จาก GKE สู่ OpenSearch</a></li>
    <li><a href="#section-3">🧠 2. พื้นฐาน Data Types ของ OpenSearch: text vs keyword</a></li>
    <li><a href="#section-6">💣 3. ปัญหาการจัดการ Dynamic JSON Payload</a></li>
    <li><a href="#section-7">💡 แนวทางที่ 1: ปล่อยจอย ให้ระบบไปเดาเองเป็น Object (Dynamic Mapping)</a></li>
    <li><a href="#section-8">📋 แนวทางที่ 2: แปลงเป็น String แล้วเก็บเป็น type text (ปลอดภัยแต่ใช้งานยาก⚠)</a></li>
    <li><a href="#section-9">🌻แนวทางที่ 3: ใช้ Data Type flattened</a></li>
    <li><a href="#section-10">🚨 4. ข้อควรระวังเมื่อใช้งาน Flattened และแนวทางอื่นๆ</a></li>
    <li><a href="#section-11">🚀 6. ทางออกสุดท้าย: ยอมใช้ Type Text แล้วสร้าง Custom Log Explorer Tool</a></li>
  </ul>
</details>

<p>ถ้าเราดูแลระบบ Microservices ที่รันอยู่บน Kubernetes (เช่น Google Kubernetes Engine — GKE) เราจะรู้ว่าการจัดการ Log ไม่ใช่แค่เรื่องของการสั่ง console.log() แล้วจบไป แต่คือเรื่องของการออกแบบ Data Pipeline และ Database Schema ที่ต้องรองรับข้อมูลระดับร้อย GB หรือหลาย TB ต่อวัน</p>

<p>โดยทั่วไปเรามักจะเริ่มต้นจากการใช้เครื่องมือสำเร็จรูปอย่าง Cloud Logging เช่นของ Google ซึ่งสะดวกมาก แต่เมื่อถึงจุดหนึ่งบิลค่า Cloud จะเริ่มทำให้เราเหงื่อตก บทความนี้จะพาไปเจาะลึกสถาปัตยกรรมการนำ Log ออกมาจัดการเองด้วย OpenSearch และพูดถึงปัญหาทางวิศวกรรมที่ว่า <strong>“เราจะออกแบบ Schema ให้รองรับ JSON Log ที่โครงสร้างเปลี่ยนไปมาตลอดเวลาได้อย่างไร โดยที่ Cluster ไม่พัง?”</strong></p>

<figure><a href="/assets/blog/gke-opensearch-mapping/01.png"><img alt="เส้นทาง log จาก GKE ผ่าน Kafka ถึง OpenSearch และตัวเลือกการทำ mapping" decoding="async" height="572" loading="lazy" src="/assets/blog/gke-opensearch-mapping/01.png" width="1024"/></a><figcaption>GKE Cloud Logging To OpenSearch Mapping (Text vs Object vs Flattened)</figcaption></figure>

<h2 id="section-1">🏗️ 1. สถาปัตยกรรม Log จาก GKE สู่ OpenSearch</h2>

<p>ก่อนที่เราจะไปแก้ปัญหาเรื่องการเก็บข้อมูล เรามาทำความเข้าใจ Data Pipeline ในที่นี้กัน การจะดึง Log ออกจาก GKE มาเข้า OpenSearch โดยไม่ให้มีคอขวด (Bottleneck) หรือข้อมูลสูญหาย เรามักจะใช้สถาปัตยกรรมดังนี้</p>

~~~text
+-------------------+       +-------------------+       +-------------------+
|    GKE Cluster    |       |   Kafka Cluster   |       | OpenSearch Cluster|
|                   |       |                   |       |                   |
|  [Pod: Service A] |       |  [Topic: logs-a]  |       |  [Index: logs-*]  |
|         | stdout  |       |         |         |       |         ^         |
|         v         |       |         v         |       |         |         |
|  [ Fluent Bit ] --|------>|    Broker 1..N    |------>|   [ Logstash /    |
|   (DaemonSet)     |       |                   |       |      Vector ]     |
+-------------------+       +-------------------+       +-------------------+
                                                                  |
                                                          +-------v-------+
                                                          |  OpenSearch   |
                                                          |  Dashboards   |
                                                          +---------------+
~~~

<p><strong>ออกแบบท่านี้ดียังไง?</strong></p>

<ol><li><strong>Fluent Bit (DaemonSet):</strong> นำ Log Agent ไปเกาะอยู่ทุกๆ Node ใน GKE เอาไว้คอยอ่านไฟล์จาก /var/log/containers/*.log ซึ่งท่านี้กิน Resource ของ Cluster น้อยมาก (ใช้ vector ของ Timber.io ของ Datadog ที่เขียนด้วยภาษา Rust ทำหน้าที่เป็นตัวกลางในการรวบรวม จัดการ และส่งต่อข้อมูล Logs, Metrics และ Traces ด้วยความเร็วสูงและใช้ทรัพยากร (CPU/Memory) ต่ำแทนก็ได้)</li><li><strong>Kafka:</strong> ระบบมักจะมีช่วง Peak load ที่มีข้อมูลเข้ามาเยอะมากๆ ถ้าเรายิง Log ตรงจาก Fluent Bit เข้า OpenSearch เลย Database อาจจะเขียนไม่ทันและพังได้ การมี Kafka คั่นกลางจะทำหน้าที่เป็น Buffer คอยรับข้อมูลมหาศาลมากองไว้ก่อน</li><li><strong>Logstash / Vector (Consumer):</strong> คอยดึง Log จาก Kafka มาแปลงรูป (Transform) เช่น การทำ GeoIP หรือ Parse JSON ก่อนที่จะยิงข้อมูลเข้า OpenSearch</li></ol>

<h3 id="section-2">⚙️ เทคนิคเสริม: ทำ Bulk Insert อย่างไรไม่ให้ช้า?</h3>

<p><strong>ในฝั่ง Consumer (Logstash/Vector) </strong>ที่ทำหน้าที่ยิงข้อมูลเข้า OpenSearch ถ้าเรายิงข้อมูลเข้าไปทีละบรรทัด (Single Insert) ระบบจะช้ามากและพังแน่นอน เราต้องใช้เทคนิคที่เรียกว่า <strong>Bulk Insert</strong> การตั้งค่าเหล่านี้จะช่วยลด Network Overhead ได้มหาศาล เพื่อให้เห็นภาพนี่คือตัวอย่างการคอนฟิกใน <strong>Logstash</strong></p>

~~~logstash
# ตัวอย่างการตั้งค่า Logstash Output Plugin
output {
  opensearch {
    hosts => ["https://opensearch-node:9200"]
    index => "logs-api-%{+YYYY.MM.dd}"

    # 1. Parallel Workers: เพิ่มจำนวน Thread ให้ดึงข้อมูลและยิงขนานกัน (ขึ้นอยู่กับจำนวน CPU Core)
    workers => 4

    # 2. Batch Size: รวบรวมให้ครบ 5,000 logs แล้วค่อยมัดรวมยิง Request เดียว (Bulk Insert)
    flush_size => 5000

    # 3. Flush Interval: แต่ถ้ารอจนครบ 5,000 ไม่ไหว ก็ให้ยิงทุกๆ 5 วินาทีแทน
    idle_flush_time => 5
  }
}
~~~

<p><strong>ปรับ Refresh Interval ที่ OpenSearch:</strong> เสริมอีกนิด โดยค่าเริ่มต้น OpenSearch จะรีเฟรช Index ทุกๆ 1 วินาที เพื่อให้ข้อมูลพร้อมถูกค้นหา (Searchable) ซึ่งกระบวนการนี้กิน CPU มาก สำหรับระบบ Log ที่ข้อมูลไหลเข้าตลอดเวลา เรายอมให้ข้อมูลค้นหาช้าลงนิดหน่อยได้ โดยไปตั้งค่า Index setting refresh_interval ให้เป็น 30 วินาที จะช่วยให้ความเร็วในการเขียน (Indexing Speed) อย่างมาก</p>

~~~opensearch
// ตัวอย่างการยิง API เพื่อตั้งค่า Refresh Interval ของ Index
PUT /logs-api-*/_settings
{
  "index": {
    "refresh_interval": "30s"
  }
}
~~~

<h2 id="section-3">🧠 2. พื้นฐาน Data Types ของ OpenSearch: text vs keyword</h2>

<p>ก่อนจะไปพูดถึงการจัดการ JSON Payload สิ่งแรกที่เราต้องเข้าใจคือวิธีที่ OpenSearch เก็บฟิลด์ข้อความ (String) มี 2 ประเภทหลักๆ คือ</p>

<h3 id="section-4">แบบที่ 1: Type text (สำหรับ Full-Text Search)</h3>

<p>เมื่อเรากำหนดฟิลด์เป็น text OpenSearch จะนำข้อความไปผ่านกระบวนการตัดคำ (Analyzer) ก่อนเก็บ</p>

<ul><li><strong>ตัวอย่างข้อมูล:</strong> "message": "User login failed due to timeout"</li><li><strong>สิ่งที่ถูกเก็บในระบบ (Inverted Index):</strong> ["user", "login", "failed", "due", "to", "timeout"]</li><li><strong>การ Query:</strong> เราสามารถใช้ match query ค้นหาคำใดคำหนึ่งในประโยคได้เลย ระบบจะหาเจอทันที</li></ul>

~~~opensearch
// Query ค้นหาคำว่า "failed" จากประโยคยาวๆ
GET /logs-api-000001/_search
{
  "query": {
    "match": {
      "message": "failed"
    }
  }
}
~~~

<h3 id="section-5">แบบที่ 2: Type keyword (เหมาะสำหรับการค้นหาแบบเป๊ะๆ)</h3>

<p>เมื่อเรากำหนดฟิลด์เป็น keyword OpenSearch จะเก็บข้อความนั้น <strong>"ทั้งประโยคเป็นก้อนเดียว"</strong> ไม่มีการตัดคำ</p>

<ul><li><strong>ตัวอย่างข้อมูล:</strong> "status": "User login failed due to timeout"</li><li><strong>สิ่งที่ถูกเก็บในระบบ:</strong> ["User login failed due to timeout"]</li><li><strong>การ Query:</strong> หากเราใช้ Query หาคำว่า failed เฉยๆ จะหาไม่เจอ เราต้องใช้ term query และค้นหาด้วยประโยคเต็มๆ แบบเป๊ะๆ เท่านั้น</li></ul>

~~~opensearch
// ถ้าพิมพ์แค่ "failed" จะไม่ได้ผลลัพธ์
// ต้องพิมพ์ประโยคเต็มเป๊ะๆ แบบนี้ ถึงจะหาเจอ
GET /logs-api-000001/_search
{
  "query": {
    "term": {
      "status": "User login failed due to timeout"
    }
  }
}
~~~

<p><em>ข้อดีของ </em><em>keyword คือเราสามารถนำไปนับจำนวน (Aggregation) สร้างกราฟพาย หรือจับเรียงลำดับ (Sort) ได้ ซึ่งฟิลด์แบบ </em><em>text ทำไม่ได้</em> แสดงตัวอย่างการนับจำนวนด้านล่าง</p>

~~~opensearch
// 1. เราส่งคำสั่ง Aggregation ไปถาม OpenSearch
GET /logs-api-000001/_search
{
  "size": 0,
  "aggs": {
    "status_count": {
      "terms": {
        "field": "status" // ฟิลด์นี้ต้องเป็น keyword
      }
    }
  }
}

// 2. ผลลัพธ์ (Result) ที่ OpenSearch ตอบกลับมา จะนับ Group by ให้เราเลย:
"aggregations": {
  "status_count": {
    "buckets": [
      { "key": "User login failed due to timeout", "doc_count": 150 },
      { "key": "User login success", "doc_count": 850 }
    ]
  }
}
// *ตัวเลข doc_count แบบนี้นี่แหละที่หน้า Dashboard อย่าง OpenSearch Dashboards หรือ Grafana ดึงไปใช้วาดกราฟพายสวยๆ ให้เราดู
~~~

<h2 id="section-6">💣 3. ปัญหาการจัดการ Dynamic JSON Payload</h2>

<p>กลับมาเข้าเรื่อง สมมติว่า Log จาก Microservices ของเรามีการแนบฟิลด์ชื่อ json_payload เข้ามาด้วย ปัญหาคือ <strong>โครงสร้างของ JSON ข้างในเปลี่ยนไปมาตลอดเวลา</strong> ลองดูความแตกต่างของ 2 Services นี้ครับ</p>

~~~opensearch
// Log จาก Service A (ระบบ Payment - โครงสร้างมีเรื่องยอดเงิน)
{
  "severity": "INFO",
  "json_payload": {
    "request": {
      "merchantId": "M12345",
      "amount": 500
    }
  }
}

// Log จาก Service B (ระบบ Authentication - โครงสร้างไม่เหมือนกับ A เลย)
{
  "severity": "ERROR",
  "json_payload": {
    "user_id": "U999",
    "action": "login",
    "retry_count": 3
  }
}
~~~

<p>เราจะจัดการกับฟิลด์ json_payload ที่คาดเดาโครงสร้างไม่ได้แบบนี้ใน OpenSearch อย่างไร? ลองมาดู 3 แนวทางกัน</p>

<h2 id="section-7">💡 แนวทางที่ 1: ปล่อยจอย ให้ระบบไปเดาเองเป็น Object (Dynamic Mapping)</h2>

<p>แนวทางนี้คือเราไม่ต้องสร้าง Index Schema ล่วงหน้า แค่ยิงข้อมูล JSON เข้าไปตรงๆ เลย OpenSearch จะมองว่า json_payload เป็น Type object และจะพยายามเดา Data Type ของฟิลด์ย่อยข้างในให้แบบอัตโนมัติ</p>

<p><strong>การเพิ่มข้อมูล</strong></p>

~~~opensearch
// ยิงข้อมูลจาก Service A เข้าระบบ
POST /logs-api-000001/_doc/1
{
  "json_payload": {
    "request": {
      "merchantId": "M12345",
      "amount": 500
    }
  }
}

// จากนั้นยิงข้อมูลจาก Service B ที่โครงสร้างต่างกันเข้ามา
POST /logs-api-000001/_doc/2
{
  "json_payload": {
    "user_id": "U999",
    "action": "login",
    "retry_count": 3
  }
}
~~~

<p><strong>สิ่งที่ OpenSearch แอบสร้างให้เบื้องหลัง (Dynamic Schema):</strong> เมื่อระบบเห็นข้อมูลด้านบนก็จะสร้าง Schema ย่อยๆ ให้เราแบบนี้</p>

<ul><li>json_payload.request.merchantId -&gt; เป็นข้อความ ระบบจึงสร้างให้เป็น text</li><li>json_payload.request.amount -&gt; เป็นตัวเลข ระบบจึงสร้างให้เป็น type long (ตัวเลข)</li><li>json_payload.user_id -&gt; เป็นข้อความ (จาก Service B) สร้างให้เป็น text</li><li>json_payload.action -&gt; เป็นข้อความ (จาก Service B) สร้างให้เป็น text</li><li>json_payload.retry_count -&gt; เป็นตัวเลข (จาก Service B) สร้างให้เป็น long</li></ul>

<p><strong>✅ ข้อดีที่หลายคนชอบ:</strong> ถ้าเราสามารถ <strong>ควบคุมมาตรฐานของ Log</strong> ได้ 100% (ไม่มีโครงสร้างแปลกปลอมหลุดมา) แนวทางนี้จะทรงพลังที่สุด เพราะเราสามารถเขียน Query ซับซ้อนได้เต็มรูปแบบ เช่น การทำ Range Query บนตัวเลข</p>

~~~opensearch
// สามารถเขียน Query หาค่าตัวเลขที่มากกว่า/น้อยกว่าได้สบายๆ
GET /logs-api-000001/_search
{
  "query": {
    "range": {
      "json_payload.request.amount": { "gte": 100 }
    }
  }
}
~~~

<p><strong>❌ ข้อควรระวัง (เสี่ยงระบบล่มจาก Limit 1,000):</strong> ปัญหาคือ OpenSearch มีข้อจำกัด (Limit) เพื่อป้องกันระบบล่ม โดยอนุญาตให้มีฟิลด์สูงสุดแค่ <strong>1,000 ฟิลด์</strong> ต่อ 1 Index</p>

<p>ลองจินตนาการว่ามี Developer เผลอส่ง Log ที่เอา UUID หรือ Timestamp มาทำเป็น Key ดู</p>

~~~json
{
  "json_payload": {
    "metrics": {
      "uuid_12345_status": "active",
      "uuid_99887_status": "inactive",
      "uuid_55555_status": "active"
      // ... ถ้ามี 1000 users ก็จะงอกมา 1000 keys
    }
  }
}
~~~

<p>เพียงแค่ Log ก้อนนี้เข้ามา OpenSearch จะนับว่า json_payload.metrics.uuid_12345_status คือ 1 ฟิลด์ uuid_99887_status คือฟิลด์ที่ 2... แป๊บเดียวจำนวนฟิลด์ย่อยจะแตกแขนงจนทะลุ 1,000 ทันที ผลลัพธ์คือ Cluster จะเริ่ม Reject การเขียน Log ตัวใหม่ทั้งหมดทันที ระบบพังและ Log หายแน่นอน</p>

<h2 id="section-8">📋 แนวทางที่ 2: แปลงเป็น String แล้วเก็บเป็น type text (ปลอดภัยแต่ใช้งานยาก⚠)</h2>

<p>เพื่อหนีปัญหา Cluster ล่มแบบข้อแรก หลายทีมเลือกวิธีให้ Logstash หรือแอปพลิเคชันแปลง JSON ทั้งก้อนเป็นตัวอักษรธรรมดาเสียเลย</p>

~~~opensearch
// สร้าง Index และระบุว่า json_payload เป็นข้อความ text ยาวๆ ก้อนเดียว
PUT /logs-api-000001
{
  "mappings": {
    "properties": {
      "json_payload": { "type": "text" }
    }
  }
}
~~~

<p><strong>ข้อดี:</strong> ปลอดภัย มีแค่ 1 ฟิลด์ (ไม่ว่าจะส่ง UUID มากี่แสนตัว ก็นับเป็น 1 string ก้อนเดียว) และค้นหาเป็นคำๆ ได้เร็วมาก <br/><strong>ข้อเสีย:</strong> ในหน้า Dashboard จะแสดงผลเป็น Text ยาวเหยียดบรรทัดเดียว อ่านยาก และเราจะไม่สามารถ Query แบบเจาะจงฟิลด์ย่อย (เช่น หาเฉพาะ merchantId) หรือไม่สามารถ Add field as column เพื่อให้ดูได้สะดวกๆได้เลย</p>

<h2 id="section-9">🌻แนวทางที่ 3: ใช้ Data Type flattened</h2>

<p>OpenSearch มี Data Type พิเศษชื่อ flattened ที่ออกแบบมาแก้ปัญหานี้โดยเฉพาะ เมื่อเราประกาศว่าฟิลด์นี้เป็น flattened ระบบจะนำ JSON แบบซ้อนทับมากางออกเป็นโครงสร้างแบนๆ และ <strong>นับรวมว่าทั้งหมดนี้คือ 1 ฟิลด์ใน Mapping เท่านั้น</strong></p>

~~~opensearch
// สร้าง Index และระบุให้ json_payload เป็น flattened
PUT /logs-api-000001
{
  "mappings": {
    "properties": {
      "severity": { "type": "keyword" },
      "json_payload": {
        "type": "flattened"
      }
    }
  }
}
~~~

<p>เมื่อเราเพิ่มข้อมูลเข้าไประบบด้วย</p>

~~~opensearch
POST /logs-api-000001/_doc/1
{
  "severity": "INFO",
  "json_payload": {
    "request": {
      "merchantId": "M12345"
    },
    "dynamic_users": {
      "uuid_111": "active",
      "uuid_222": "inactive"
    }
  }
}
~~~

<p>การทำงานเบื้องหลังของ OpenSearch จะดึงเฉพาะ “ค่าสุดท้าย (Leaf values)” ออกมาเก็บ และแอบแปลงให้มันเป็นแบบ keyword ทั้งหมด (ไม่ว่าจะเป็นตัวเลขหรือข้อความ) เช่น</p>

<ul><li>json_payload.request.merchantId -&gt; มีค่าเป็น "M12345"</li><li>json_payload.dynamic_users.uuid_111 -&gt; มีค่าเป็น "active"</li><li>json_payload.dynamic_users.uuid_222 -&gt; มีค่าเป็น "inactive"</li></ul>

<p><strong>ข้อดี</strong></p>

<ol><li>หมดปัญหาเรื่องฟิลด์เกิน 1,000 ต่อให้ส่ง UUID เข้ามาพันตัวแบบ Service B มันก็จะรวบนับเป็น 1 ฟิลด์ Mapping เสมอ Cluster ปลอดภัย 100%</li><li>เราสามารถ Query แบบระบุ Key ย่อยได้แม่นยำมาก (จุดที่ Type Text ทำไม่ได้)</li></ol>

~~~opensearch
// สามารถระบุพาธของ JSON เพื่อหา merchantId ได้เลย
GET /logs-api-000001/_search
{
  "query": {
    "term": {
      "json_payload.request.merchantId": "M12345"
    }
  }
}
~~~

<p>3. บนหน้า Dashboard ข้อมูลจะถูกแสดงเป็นรูปแบบ JSON Tree ทำให้เราคลิกขยายดูเป็นชั้นๆ ได้ อ่านง่ายกว่าแบบ Text ล้วนมาก</p>

<h2 id="section-10">🚨 4. ข้อควรระวังเมื่อใช้งาน Flattened และแนวทางอื่นๆ</h2>

<p>จากการที่ระบบแอบแปลงค่าทุกอย่างใน Flattened ให้กลายเป็น keyword เพื่อรวบฟิลด์ ทำให้เราต้องเสียความสามารถบางอย่างไป ลองมาดูตัวอย่างเพื่อให้เห็นภาพชัดเจนครับ สมมติเรามี Log หนึ่งตัวที่ส่งเข้ามาดังนี้</p>

~~~opensearch
POST /logs-api-000001/_doc/2
{
  "json_payload": {
    "amount": 99,
    "message": "Consume successfully in 5ms"
  }
}
~~~

<p><strong>ข้อจำกัดที่ 1: ตัวเลขกลายเป็นข้อความ </strong>ทำให้พังเมื่อทำ Range Query) เพราะค่าตัวเลข 99 จะถูกมองว่าเป็นอักษร "99" หากเราพยายามค้นหาว่ามี Log ไหนบ้างที่ยอดเงินน้อยกว่า 100 เราจะเขียน Query หาค่า &lt; 100 ไม่ได้เลย เพราะมันจะเปรียบเทียบตามตัวอักษรเรียงตามพจนานุกรม (Lexicographical) ซึ่ง "99" เริ่มต้นด้วยเลข 9 จะถูกมองว่ามีค่ามากกว่า "100" ที่เริ่มด้วยเลข 1</p>

<p><strong>ข้อจำกัดที่ 2: ค้นหาเป็นคำๆ ยากขึ้น (ไม่มี Analyzer)</strong> เพราะฟิลด์ถูกจัดเก็บเป็นก้อนเดียว (keyword) มันจึงไม่มีการตัดคำ หากเราต้องการหา Log ที่เกิดคำว่า successfully เราจะใช้ match query ตรงๆ ไม่ได้</p>

<p><strong>ทางออกสำหรับการค้นหาคำ (Workarounds):</strong> ในโลกความเป็นจริง ไม่มีใครสามารถมานั่งพิมพ์ข้อความ Exact match ยาวๆ เป๊ะๆ เพื่อหา error หรอกครับ ถ้าเราใช้ Flattened แล้วต้องหาเฉพาะคำ เรามีทางเลือกดังนี้</p>

<p><strong>1. ใช้ Wildcard Query (ช้าแต่ทำได้):</strong> เราสามารถใส่ * คร่อมคำที่ต้องการได้ ระบบจะกวาดหาคำว่า successfully ที่แทรกอยู่ตรงไหนก็ได้</p>

~~~opensearch
GET /logs-api-000001/_search
{
  "query": {
    "wildcard": {
      "json_payload.message": {
        "value": "*successfully*"
      }
    }
  }
}
~~~

<p><strong><em>คำเตือน </em></strong><em>ประสิทธิภาพ ของ</em>การใช้ Wildcard Query ที่ขึ้นต้นด้วย * จะสแกนข้อมูล <strong>หนักและช้ามาก</strong> ระบบจะต้องกวาดหาจากคำศัพท์ทั้งหมดใน Index (ต่างจากการค้นหาบนฟิลด์ประเภท text ที่หาจาก Inverted Index ได้เร็วกว่ามหาศาล) ถ้า Log มีปริมาณเยอะ Cluster อาจจะทำงานหนักจนหน่วงได้เลยครับ</p>

<p><strong>2. ใช้ Hybrid Schema:</strong> สกัดฟิลด์ข้อความยาวๆ อย่าง message ออกมาไว้ระดับ Root level และกำหนดให้เป็น text ส่วน JSON ยิบย่อยที่เหลือค่อยจับลง flattened แต่ในโลกความเป็นจริง การจะบังคับให้ Developer ทุกทีมส่ง Log แบบ Hybrid Schema อย่างเคร่งครัดอาจเป็นเรื่องที่ควบคุมไม่ได้และไม่ flexible อย่างมาก</p>

<p><strong>3. ยอมถอยกลับไปใช้ Type </strong><strong>text แล้วสร้างเครื่องมืออ่าน Log เอง:</strong> หากพบว่า flattened และ Wildcard Query ทำให้ระบบช้าเกินไป ทางออกที่ยั่งยืนที่สุดคือการ <strong>"ยอมรับข้อจำกัด"</strong> แล้วกลับไปใช้แนวทางการแปลง JSON เป็น String เก็บลงฟิลด์ text เพื่อแลกกับความเร็วในการค้นหาที่เสถียรที่สุด แล้วไปแก้ปัญหาเรื่องการอ่านยากด้วยวิธีในหัวข้อถัดไปครับ</p>

<h2 id="section-11">🚀 6. ทางออกสุดท้าย: ยอมใช้ Type Text แล้วสร้าง Custom Log Explorer Tool</h2>

<p>จากหัวข้อ 4.3 หากเราประเมินแล้วว่าไม่สามารถควบคุมโครงสร้าง Log ข้ามทีมได้ และต้องการความเร็วในการ Search คำแบบ Full-text สูงสุด เราจึงจำเป็นต้องนำ JSON ไป Stringify แล้วโยนเข้าฟิลด์ที่เป็น type: text</p>

<p>ผลที่ตามมาคือ OpenSearch Dashboards (หรือ Kibana) จะหมดประโยชน์ในการอ่าน Log แบบสวยงามหรือไม่สามารถทำ Add feild as column ไปในทันที เพราะมันจะแสดงผลเป็น String ยาวเหยียด</p>

<p>นี่จึงเป็นจุดเริ่มต้นที่ทำให้เราอาจจะต้องสร้าง <strong>“Custom Log Explorer”</strong> ของตัวเองขึ้นมาใช้งานแทน เพื่อแลกกับ cost logging ที่ถูกลง ขออธิบาย Concept เอาไว้คร่าวๆดังนี้</p>

<ul><li><strong>ต่อ API ตรงผ่าน REST API:</strong> OpenSearch มี Search API (GET /_search) ที่ใช้งานง่ายมาก เราสร้าง Web Application (เช่น React, Vue.js) หรือ CLI Tool เพื่อยิง Request ไปดึง Log ข้อมูล text มาโดยตรง</li><li><strong>Frontend ทำหน้าที่ Parse JSON:</strong> เมื่อแอปพลิเคชันของเราดึงค่า json_payload ที่เป็น String ก้อนยาวๆ มาได้ เราแค่จับมันทำ JSON.parse() บนฝั่ง Frontend แล้วนำไป Render เข้า Component สวยๆ (JSON Tree Viewer) ให้ Developer คลิกขยายดูได้เลย</li><li><strong>UX/UI ที่เป็นมิตรกับ Developer:</strong> ตัดฟีเจอร์ซับซ้อนของ Dashboards ทิ้งไป แล้วออกแบบ UI ให้เหมาะสมกับทีมนั้นๆ เช่นทำแค่ช่องค้นหาคล้ายๆ Google Search, มี Dropdown เลือก Environment, และมีปุ่ม Copy Log Payload ได้ทันที เป็นต้น</li></ul>

<figure><a href="/assets/blog/gke-opensearch-mapping/02.png"><img alt="หน้าจอ ROO OpenSearch Log Explorer สำหรับสำรวจ log" decoding="async" height="525" loading="lazy" src="/assets/blog/gke-opensearch-mapping/02.png" width="1024"/></a><figcaption>ROLE: ROO OpenSearch Log Explorer <a href="https://chromewebstore.google.com/detail/cdeikjmifclmknlifkgfjjkmofoendbk">https://chromewebstore.google.com/detail/cdeikjmifclmknlifkgfjjkmofoendbk?utm_source=item-share-cb</a></figcaption></figure>

<figure><a href="/assets/blog/gke-opensearch-mapping/03.jpg"><img alt="ตัวอย่างการดูข้อมูล log ใน ROO OpenSearch Log Explorer" decoding="async" height="640" loading="lazy" src="/assets/blog/gke-opensearch-mapping/03.jpg" width="1024"/></a><figcaption>ROLE: ROO OpenSearch Log Explorer <a href="https://chromewebstore.google.com/detail/cdeikjmifclmknlifkgfjjkmofoendbk">https://chromewebstore.google.com/detail/cdeikjmifclmknlifkgfjjkmofoendbk?utm_source=item-share-cb</a></figcaption></figure>

<figure><a href="/assets/blog/gke-opensearch-mapping/04.jpg"><img alt="ตัวอย่างผลลัพธ์จาก ROO OpenSearch Log Explorer" decoding="async" height="640" loading="lazy" src="/assets/blog/gke-opensearch-mapping/04.jpg" width="1024"/></a><figcaption>ROLE: ROO OpenSearch Log Explorer <a href="https://chromewebstore.google.com/detail/cdeikjmifclmknlifkgfjjkmofoendbk">https://chromewebstore.google.com/detail/cdeikjmifclmknlifkgfjjkmofoendbk?utm_source=item-share-cb</a></figcaption></figure>

<p>บางครั้งคำตอบคือการยอมใช้ Type text คู่กับการสร้าง Custom Tool คือท่า "เจ็บแต่จบ" ที่สมดุลที่สุด ? ในแง่ของ Architecture แต่ก็แลกมากับการส่งผ่านภาระไปให้คนใช้งาน 🫢 โดยที่เราได้ Cluster ที่ปลอดภัย 100% คือใช้ฟิลด์เดียวจบ สามารถค้นหาคำได้เร็วที่สุดด้วย Inverted Index และยังมีหน้า UI ที่ใช้งานได้ตอบโจทย์ Developer ในทีมมากที่สุด! (แต่ต้องไปทำเองนะ… 🙂‍↕️)</p>
