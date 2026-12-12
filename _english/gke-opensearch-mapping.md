---
redirect_from: /en/blog/gke-opensearch-mapping/
title: "From GKE logs to OpenSearch"
description: "Compare text search, dynamic objects and flattened payloads for logs that vary from one service to the next."
---

<details class="contents">
  <summary>Contents</summary>
  <ul>
    <li><a href="#section-1">Getting logs from GKE to OpenSearch</a></li>
    <li><a href="#section-3">Text and keyword fields</a></li>
    <li><a href="#section-6">What happens when a JSON payload changes?</a></li>
    <li><a href="#section-7">Option one — let the cluster infer an object</a></li>
    <li><a href="#section-8">Option two — store the payload as text</a></li>
    <li><a href="#section-9">Option three — keep a flattened payload</a></li>
    <li><a href="#section-10">Where the trade-offs appear</a></li>
    <li><a href="#section-11">Making text logs easier to read</a></li>
  </ul>
</details>

A log line looks simple at the point where a service writes it. When hundreds of gigabytes of messages arrive from different teams, the shape of each line becomes a storage and search problem. How do we handle a JSON field that changes shape across services?

<figure><a href="/assets/blog/gke-opensearch-mapping/01.png"><img alt="The path from GKE to OpenSearch and the main mapping choices" decoding="async" height="572" loading="lazy" src="/assets/blog/gke-opensearch-mapping/01.png" width="1024"/></a><figcaption>The path from GKE to OpenSearch and the main mapping choices</figcaption></figure>

<h2 id="section-1">Getting logs from GKE to OpenSearch</h2>

A node-level collector such as Fluent Bit reads the container logs. Kafka buffers bursts. Logstash or Vector can then transform batches of messages before sending them to the search cluster.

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

<h3 id="section-2">Keeping up with bulk writes</h3>

Batching spreads the cost of a request across more events. The refresh interval also matters. A longer interval gives the cluster more time to index a batch, at the cost of a delay before new data appears in a search.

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

~~~opensearch
// ตัวอย่างการยิง API เพื่อตั้งค่า Refresh Interval ของ Index
PUT /logs-api-*/_settings
{
  "index": {
    "refresh_interval": "30s"
  }
}
~~~

<h2 id="section-3">Text and keyword fields</h2>

<h3 id="section-4">Text for full-text search</h3>

An analyzer breaks a message into tokens. A search for a word such as “failed” can find a longer sentence that contains it.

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

<h3 id="section-5">Keywords for exact matches</h3>

A keyword preserves an entire value. It works well for a service name, severity or identifier and for counting events grouped by that value.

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

<h2 id="section-6">What happens when a JSON payload changes?</h2>

A payment service and another service can use the same field name for different things. An amount might come through as a number in one event and an incompatible structure in another.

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

<h2 id="section-7">Option one — let the cluster infer an object</h2>

Dynamic mapping is convenient when the fields are predictable. The cluster learns their types and can perform numeric comparisons.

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

When subsequent messages disagree with that first mapping, ingestion can fail. Large numbers of distinct keys also increase the number of fields in the index.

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

<h2 id="section-8">Option two — store the payload as text</h2>

Serialize the JSON before indexing it. New keys no longer create new fields. Full-text search stays useful, although filtering by a particular nested value and reading an escaped payload become more difficult.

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

<h2 id="section-9">Option three — keep a flattened payload</h2>

The original examples below illustrate the `flattened` syntax. Field names and supported queries vary between search engines and versions. Check the mapping types available on your cluster before reusing the examples.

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

A merchant identifier makes a good example of the kind of value we want to look up by path.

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

<h2 id="section-10">Where the trade-offs appear</h2>

Comparing numbers as strings can produce surprising range results. A flattened value may also lack the tokenization needed to search for a word inside a sentence. Wildcards can help in some cases, but the queries may be costly.

~~~opensearch
POST /logs-api-000001/_doc/2
{
  "json_payload": {
    "amount": 99,
    "message": "Consume successfully in 5ms"
  }
}
~~~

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

A hybrid approach extracts important fields such as severity and message, gives each an explicit mapping and leaves the variable remainder in a separate payload.

<h2 id="section-11">Making text logs easier to read</h2>

When teams cannot agree on a stable schema, keeping the searchable text and parsing it for display can be a practical compromise. That was the motivation for ROO OpenSearch Log Explorer. The reader can expand structured data without asking the cluster to index every possible nested field.

<figure><a href="/assets/blog/gke-opensearch-mapping/02.png"><img alt="Exploring logs in ROO OpenSearch Log Explorer" decoding="async" height="525" loading="lazy" src="/assets/blog/gke-opensearch-mapping/02.png" width="1024"/></a><figcaption>Exploring logs in ROO OpenSearch Log Explorer</figcaption></figure>
<figure><a href="/assets/blog/gke-opensearch-mapping/03.jpg"><img alt="Viewing the fields of a log entry" decoding="async" height="640" loading="lazy" src="/assets/blog/gke-opensearch-mapping/03.jpg" width="1024"/></a><figcaption>Viewing the fields of a log entry</figcaption></figure>
<figure><a href="/assets/blog/gke-opensearch-mapping/04.jpg"><img alt="Example results from the log explorer" decoding="async" height="640" loading="lazy" src="/assets/blog/gke-opensearch-mapping/04.jpg" width="1024"/></a><figcaption>Example results from the log explorer</figcaption></figure>

The extra work moves to the viewing tool, so its maintenance cost belongs in the decision too.

- [ROO OpenSearch Log Explorer on the Chrome Web Store](https://chromewebstore.google.com/detail/cdeikjmifclmknlifkgfjjkmofoendbk)
