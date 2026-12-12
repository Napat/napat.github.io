---
title: "เปิดความลับ! เผยกลยุทธ์เลขเด็ด ซื้อหวย N3 แบบโคตรเซียน"
original_date: "2024-12-01"
original_url: "https://medium.com/@napatrc/%E0%B9%80%E0%B8%9B%E0%B8%B4%E0%B8%94%E0%B8%84%E0%B8%A7%E0%B8%B2%E0%B8%A1%E0%B8%A5%E0%B8%B1%E0%B8%9A%E0%B8%AA%E0%B8%A7%E0%B8%A3%E0%B8%A3%E0%B8%84%E0%B9%8C-%E0%B9%80%E0%B8%9C%E0%B8%A2%E0%B8%81%E0%B8%A5%E0%B8%A2%E0%B8%B8%E0%B8%97%E0%B8%98%E0%B9%8C%E0%B9%80%E0%B8%A5%E0%B8%82%E0%B9%80%E0%B8%94%E0%B9%87%E0%B8%94-%E0%B8%8B%E0%B8%B7%E0%B9%89%E0%B8%AD%E0%B8%AB%E0%B8%A7%E0%B8%A2-n3-%E0%B9%81%E0%B8%9A%E0%B8%9A%E0%B9%82%E0%B8%84%E0%B8%A3%E0%B8%95%E0%B9%80%E0%B8%8B%E0%B8%B5%E0%B8%A2%E0%B8%99-1200afdcbdfc"
subject: "Probability · Python"
topics: "Probability,Python"
description: "สำรวจความน่าจะเป็นและค่าคาดหมายของสลาก N3 ด้วยข้อมูลการออกรางวัลเดือนธันวาคม 2567"
image: "/assets/blog/n3-expected-value/02.jpg"
preview: "/assets/blog/n3-expected-value/preview.webp"
---

<details class="contents">
  <summary>สารบัญ</summary>
  <ul>
    <li><a href="#section-1">N3 คืออะไร ?</a></li>
    <li><a href="#section-2">สมการ Expectancy กับฉลาก N3</a></li>
    <li><a href="#section-4">คำนวณผลลัพธ์ Expectancy</a></li>
    <li><a href="#section-5">สรุป</a></li>
    <li><a href="#section-6">References</a></li>
  </ul>
</details>

<p>ก่อนอื่นขอออกตัวก่อนเลยว่าปกติไม่ได้ซื้อหวย แต่วันนี้ไปได้ยินน้องๆ คุยกันเรื่อง N3 ที่เพิ่งเปิดตัวมาไม่นาน ตอนแรกก็ฟังแค่ผ่านๆ แต่พอได้ยินรายละเอียดบางอย่าง เอ๊ะ! ฟังดูแล้วมีมุมที่น่าสนใจเลยนี่นา ก็เลยลองศึกษาดูซักหน่อย</p>

<h2 id="section-1">N3 คืออะไร ?</h2>

<p>คนที่อยู่ในวงการคงจะทราบกันดีอยู่แล้วว่า N3 นั้นถูกสร้างขึ้นมาที่บริเวณอนุสาวรีย์ชัยสมรภูมิ…</p>

<p>…ใช่แล้วครับ! ที่จริงแล้ว N3 นั้นหมายถึงสถานีรถไฟฟ้าสายสีเขียวอ่อนๆที่อยู่ใจกลางกรุงเทพนั่นเอง</p>

<figure><a href="/assets/blog/n3-expected-value/01.png"><img alt="ป้ายสถานีอนุสาวรีย์ชัยสมรภูมิ รหัส N3" decoding="async" height="273" loading="lazy" src="/assets/blog/n3-expected-value/01.png" width="1024"/></a><figcaption>🚇 กรุณาเดินเข้าด้านในของขบวนรถและจับห่วง เสา หรือราวตลอดการเดินทาง 🚇</figcaption></figure>

<p>ok ขอจบมุกตลกประจำวันไว้แค่นี้… 🙏🙏🙏 มาเข้าเรื่องของเรากันดีกว่า</p>

<figure><a href="/assets/blog/n3-expected-value/02.jpg"><img alt="สลากตัวเลขสามหลัก N3" decoding="async" height="473" loading="lazy" src="/assets/blog/n3-expected-value/02.jpg" width="900"/></a></figure>

<p>ฉลาก N3 เป็นการเสี่ยงโชครูปแบบใหม่ที่ให้ผู้เล่นเลือกซื้อเลข 3 หลัก ตั้งแต่ 000 ถึง 999 ในราคาต่อใบเพียง 20 บาท จุดที่น่าสนใจที่แตกต่างจากฉลาก 6 หลักทั่วไปหรือฉลาก L6 ก็คือ เราสามารถเลือกซื้อเลขของ N3 ซ้ำได้ตามใจเท่าไหร่ก็ได้ผ่านแอป “เป๋าตัง” ซึ่งเงินรางวัลที่จะได้รับจะขึ้นอยู่กับยอดขายรวมของเลขนั้นๆ รายได้จากการขายทั้งหมดจะถูกจัดสรร 60% เป็นเงินรางวัลให้กับผู้ถูกรางวัลในหลากหลายรูปแบบ</p>

<p><strong>ฉลาก N3 ให้รางวัลอย่างไร?</strong></p>

<figure><a href="/assets/blog/n3-expected-value/03.jpg"><img alt="ประเภทของรางวัลสลาก N3" decoding="async" height="1024" loading="lazy" src="/assets/blog/n3-expected-value/03.jpg" width="1024"/></a></figure>

<p>ขั้นแรก มาเริ่มทำความเข้าใจการให้รางวัลของฉลาก N3 กันก่อน เงินรางวัลจะถูกแบ่งออกเป็น 4 ประเภทดังนี้</p>

<ol><li><strong>รางวัล 3 ตรง(เต็ง)</strong>: กลุ่มผู้ถูกรางวัลนี้จะได้รับ 30% ของเงินรางวัลรวม ผู้ถูกรางวัลจะต้องซื้อเลขให้ตรงกับเลขที่ออก 3 หลักท้ายของรางวัลที่ 1 ของฉลาก L6 เช่น ถ้าฉลากรางวัลที่ 1 คือเลข 536962 จะต้องซื้อฉลาก N3 เลข 962 จึงจะถูกรางวัลนี้ เงินรางวัลจะถูกแบ่งให้กับผู้ซื้อฉลาก N3 เลขดังกล่าวทุกคนเท่าๆ กัน</li><li><strong>รางวัลสลับหลัก(โต๊ด)</strong>: กลุ่มผู้ถูกรางวัลนี้จะได้รับ 30% ของเงินรางวัลรวมเช่นเดียวกับรางวัล 3 ตัวตรง โดยครอบคลุมเลขทั้งหมดที่เป็นการสลับตำแหน่ง จากตัวอย่างก็คือ 269, 296, 629, 692, 926 เป็นต้น อย่างไรก็ดี ถ้ารางวัลสามตัวตรงมีเลขซ้ำกันเช่น 044 ก็จะทำรางวัลเลขสลับหลักคือ 404, 440 (โอกาสถูกรางวัลน้อยลง แต่กลุ่มเลขที่จะหารรางวัลก็ลดตามลงไปด้วย) และมีกฏอีกข้อหนึ่งคือตัวเลขตอง NNN จะไม่ได้รับรางวัลเลขสลับนี้</li><li><strong>รางวัล 2 ตรง</strong>: กลุ่มผู้ถูกรางวัลนี้จะได้รับ 39% ของเงินรางวัลรวม การถูกรางวัลจะต้องมีเลข 2 ตัวท้ายตรงกับรางวัล 2 ตัวท้ายของฉลาก L6 เช่น ถ้ารางวัลเลขท้าย 2 ตัวคือ 32 ฉลาก N3 ที่จะได้รับรางวัลก็คือกลุ่มเลข 10 ตัว ได้แก่ 023, 123, 223, …, 923</li><li><strong>รางวัลพิเศษ</strong>: สำหรับผู้ถูกรางวัล 3 ตัวตรง 1 คน จะสุ่มได้รับ 1% ของเงินรางวัลรวม</li></ol>

<figure><a href="/assets/blog/n3-expected-value/04.png"><img alt="แผนผังการจัดสรรเงินรางวัล" decoding="async" height="770" loading="lazy" src="/assets/blog/n3-expected-value/04.png" width="972"/></a></figure>

<p><strong>แนวคิดเริ่มต้นเพื่อหาเลข N3 ที่น่าซื้อ</strong></p>

<p>ไอเดียตั้งต้นก็คือ <em>เนื่องจากเงินรางวัลขึ้นอยู่กับยอดขายของเลขที่เราซื้อ</em> ดังนั้นเราจะทำการวิเคราะห์ว่ารางวัลที่ได้รับจากฉลาก N3 นั้นคุ้มค่าหรือไม่ โดยการอาศัยสมการของนักพนัน (Expectancy) มาสร้างเป็นโมเดลทางคณิตศาสตร์อย่างง่ายเพื่อช่วยในการประเมินและหาโอกาสในการทำกำไรในระยะยาวเมื่อซื้อฉลาก N3</p>

<figure><a href="/assets/blog/n3-expected-value/05.png"><img alt="ภาพประกอบการคำนวณค่าคาดหมาย" decoding="async" height="480" loading="lazy" src="/assets/blog/n3-expected-value/05.png" width="478"/></a></figure>

<p><strong>สมการ Expectancy คืออะไร?</strong></p>

<p>“สมการ Expectancy” อาจฟังดูเหมือนสูตรคณิตศาสตร์ซับซ้อนสำหรับผู้ที่ไม่คุ้นเคย แต่อย่าพึ่งกลัวไป มันไม่ได้ซับซ้อนขนาดนั้น สมการนี้เป็นเครื่องมือที่นักพนัน นักเก็งกำไรและนักลงทุนนำไปใช้คำนวณโอกาสทำกำไรเฉลี่ยในระยะยาวเพื่อช่วยให้เราประเมินได้ว่าการลงทุนในเกมเสี่ยงโชคนั้นๆคุ้มค่าหรือไม่ โดยอ้างอิงจากโอกาสในการชนะและขนาดของรางวัล</p>

<blockquote>Expectancy = ( โอกาสชนะ × เงินที่ได้ ) − ( โอกาสแพ้ × เงินที่เสีย )</blockquote>

<p>ผลลัพธ์ของสมการ Expectancy แบ่งออกเป็น 3 แบบ</p>

<ol><li><strong>Expectancy เป็นบวก</strong> — มีโอกาสทำกำไรในระยะยาว</li><li><strong>Expectancy เป็นศูนย์</strong> — เสมอตัว ไม่ขาดทุน ไม่ได้กำไร</li><li><strong>Expectancy เป็นลบ</strong> — มีโอกาสขาดทุนในระยะยาว</li></ol>

<p><strong>ตัวอย่างง่ายๆ ของการใช้งาน Expectancy</strong></p>

<p>ลองนึกถึงการทอยเหรียญ กำหนดให้ถ้าออกหัวเราจะได้เงิน 2 บาท ถ้าออกก้อยเราจะเสีย 1 บาท โอกาสที่ออกหัวหรือก้อยมีค่าเท่ากันคือ 50% นำมาแทนค่าในสูตร Expectancy ได้ดังนี้</p>

<blockquote>Expectancy = (0.5 × 2) − (0.5 × 1) = 1 − 0.5 = 0.5</blockquote>

<p>หมายความว่าทุกครั้งที่ทอยเหรียญ เรามีโอกาสกำไรเฉลี่ย 0.5 บาทต่อการทอยหนึ่งครั้ง ถือว่าเกมนี้มี Expectancy เป็นบวก เกมส์นี้น่าเล่นในระยะยาว</p>

<h2 id="section-2">สมการ Expectancy กับฉลาก N3</h2>

<h3 id="section-3">ตัวแปรที่ใช้คำนวณ</h3>

<ul><li>Ntotal​: จำนวนใบฉลากที่ขายได้ทั้งหมด</li><li>Nn: จำนวนใบฉลากที่ได้รับรางวัลประเภทที่ n</li><li>P: ราคาฉลากต่อใบ (20 บาท)</li><li>Prize Pool: เงินรางวัลรวม = Ntotal × P × 0.6</li></ul>

<p>เงินรางวัลถูกแบ่งตามประเภทดังนี้</p>

<ol><li><strong>รางวัล 3 ตัวตรง</strong>: Prize1 = Prize Pool × 0.3</li><li><strong>รางวัลเลขสลับ</strong>: Prize2 = Prize Pool × 0.3</li><li><strong>รางวัล 2 ตัวท้าย</strong>: Prize3 = Prize Pool × 0.39</li><li><strong>รางวัลพิเศษ</strong>: Prize4 = Prize Pool × 0.01</li></ol>

<p>ความน่าจะเป็นในการถูกรางวัล เพื่อคำนวณ Expectancy เราต้องรู้ความน่าจะเป็นในการแพ้หรือชนะในแต่ละรางวัลสำหรับฉลากเลข XYZ (โดยที่ X ≠ Y ≠ Z)</p>

<ul><li>Pwin1 = 1 / 1000​</li><li>Pwin2 = 5 / 1000</li><li>Pwin3 = 10 / 1000</li><li>Pwin4 = 1 / (N1 × 1000)</li></ul>

<figure><a href="/assets/blog/n3-expected-value/06.png"><img alt="ตารางโอกาสถูกรางวัลแต่ละประเภท" decoding="async" height="576" loading="lazy" src="/assets/blog/n3-expected-value/06.png" width="1024"/></a></figure>

<p><strong>Expectancy </strong>สำหรับเลข XYZ เขียนได้ดังนี้</p>

<figure><a href="/assets/blog/n3-expected-value/07.png"><img alt="สมการกรณีเลขไม่ซ้ำกัน" decoding="async" height="34" loading="lazy" src="/assets/blog/n3-expected-value/07.png" width="1024"/></a><figcaption>Expectancy — XYZ</figcaption></figure>

<p>สมการข้างต้นเป็นสมการอย่างง่ายที่ใช้สำหรับเลขในรูปแบบ XYZ แต่หากต้องการคำนวณอย่างแม่นยำ จำเป็นต้องคิดถึงกรณีเฉพาะบางกรณี โดยเราต้องปรับเทอม Pwin2 ในกรณีของเลขที่มีตัวซ้ำด้วยการคำนวณค่าการเรียงสับเปลี่ยน (Permutations) ตัวอย่างเช่น</p>

<ul><li>เลข 044 มี Permutations เท่ากับ <em>3! / 2! = 3</em> วิธี ได้แก่ 044, 404 และ 440 เมื่อตัดเลขที่ถูกรางวัลสามตัวตรงออก จะเหลือเพียง <em>3 - 1 = 2</em> วิธี ดังนั้นในการคำนวณค่า Pwin2 จึงต้องใช้เลข 2 แทนเลข 5 ของสมการ XYZ เพื่อให้สะท้อนโอกาสที่แท้จริง</li></ul>

<p>เราสามารถเขียนสมการ Expectancy ของฉลาก N3 ในรูปทั่วไปสำหรับเลข ABC โดยที่ A, B และ C สามารถซ้ำกัน 1 เลขได้ดังนี้</p>

<figure><a href="/assets/blog/n3-expected-value/08.png"><img alt="สมการกรณีเลขซ้ำสองหลัก" decoding="async" height="57" loading="lazy" src="/assets/blog/n3-expected-value/08.png" width="1024"/></a><figcaption>Expectancy — ABC</figcaption></figure>

<p>อย่างไรก็ตาม หากเป็นเลขตอง(NNN) เช่น 111, 222 ฯลฯ การคำนวณ Expectancy จะต้องตัดเทอมที่สอง <em>((P(ABC)-1) / 1000 × 0.3 × Ntotal × P × 0.6 / N2)</em> เนื่องจากเลขตองไม่สามารถถูกรางวัลดังกล่าวได้</p>

<figure><a href="/assets/blog/n3-expected-value/09.png"><img alt="สมการกรณีเลขซ้ำสามหลัก" decoding="async" height="39" loading="lazy" src="/assets/blog/n3-expected-value/09.png" width="971"/></a><figcaption>Expectancy — NNN</figcaption></figure>

<h2 id="section-4">คำนวณผลลัพธ์ Expectancy</h2>

<figure><a href="/assets/blog/n3-expected-value/10.jpg"><img alt="ตัวอย่างหน้าจอแสดงรายละเอียดสลาก" decoding="async" height="409" loading="lazy" src="/assets/blog/n3-expected-value/10.jpg" width="728"/></a></figure>

<p>ถ้าเราลองเข้าไปดูข้อมูลยอดขายฉลาก N3 จากในแอปเป๋าตังในหน้า “เช็กเลขขายดี” เราจะเห็นว่ามีรายละเอียดเพียงพอที่จะนำไปใช้วิเคราะห์ผลตอบแทนคาดหวัง (Expectancy) ของตัวเลขแต่ละตัว</p>

<figure><a href="/assets/blog/n3-expected-value/11.png"><img alt="ข้อมูลยอดขายและรางวัล N3" decoding="async" height="958" loading="lazy" src="/assets/blog/n3-expected-value/11.png" width="928"/></a><figcaption>N3 Sales &amp; Rewards</figcaption></figure>

<p>เพื่อคำนวณค่า Expectancy ของฉลาก N3 อย่างแม่นยำ เราจึงเขียนโปรแกรมเพื่อช่วยประมวลผลข้อมูลตามโมเดลคณิตศาสตร์ที่กล่าวไปแล้วได้ดังนี้</p>

~~~python
class N3Recommender:
    ...
    def calculate_n2_min_max_permutations(self, target_number, combined_data=None):
        if combined_data is None:
            combined_data = self.data

        perms = set(''.join(p) for p in permutations(target_number))
        n2_values = []

        for perm in perms:
            perm_group_sum = sum(combined_data.get(other_perm, {}).get('ltSold', 0)
                                for other_perm in perms if other_perm != perm)
            n2_values.append(perm_group_sum)

        perm_cnt = len(perms)

        return min(n2_values, default=0), max(n2_values, default=0), perm_cnt

    def calculate_n3(self, lt_number, combined_data=None):
        if combined_data is None:
            combined_data = self.data

        two_digit_suffix = lt_number[1:]
        return sum(combined_data.get(f"{prefix}{two_digit_suffix}", {}).get('ltSold', 0)
                for prefix in '0123456789')

    def calculate_individual_expectancy(self, n1, n2, n3, ntotal, n2_perm_cnt, P=20, is_triple=False):
        n1_expectancy = (1 / 1000) * (0.3 * ntotal * P * 0.6 / n1) if n1 != 0 else 0
        n2_expectancy = ((n2_perm_cnt - 1)/ 1000) * (0.3 * ntotal * P * 0.6 / n2) if not is_triple and n2 != 0 else 0
        n3_expectancy = (10 / 1000) * (0.39 * ntotal * P * 0.6 / n3) if n3 != 0 else 0
        n4_expectancy = (1 / (n1 * 1000)) * (0.01 * ntotal * P * 0.6) if n1 != 0 else 0

        expectancy = n1_expectancy + n2_expectancy + n3_expectancy + n4_expectancy - P

        return expectancy
    ...
~~~

<p>เมื่อสั่งให้โปรแกรมทำงาน เราก็จะได้ผลลัพธ์ดังนี้</p>

<figure><a href="/assets/blog/n3-expected-value/12.png"><img alt="สถิติงวด 1 ธันวาคม 2567 ชุดแรก" decoding="async" height="573" loading="lazy" src="/assets/blog/n3-expected-value/12.png" width="1024"/></a><figcaption>N3 งวดวันที่ 01 ธันวาคม 2567</figcaption></figure>

<figure><a href="/assets/blog/n3-expected-value/13.png"><img alt="สถิติงวด 1 ธันวาคม 2567 ชุดที่สอง" decoding="async" height="594" loading="lazy" src="/assets/blog/n3-expected-value/13.png" width="1024"/></a><figcaption>N3 งวดวันที่ 01 ธันวาคม 2567</figcaption></figure>

<figure><a href="/assets/blog/n3-expected-value/14.png"><img alt="สถิติงวด 1 ธันวาคม 2567 ชุดที่สาม" decoding="async" height="594" loading="lazy" src="/assets/blog/n3-expected-value/14.png" width="1024"/></a><figcaption>N3 งวดวันที่ 01 ธันวาคม 2567</figcaption></figure>

<figure><a href="/assets/blog/n3-expected-value/15.png"><img alt="รายละเอียดค่าคาดหมายที่คำนวณได้" decoding="async" height="590" loading="lazy" src="/assets/blog/n3-expected-value/15.png" width="917"/></a><figcaption>ซูมเข้ามาดูข้อมูลที่ค่า expectancy เป็นบวก</figcaption></figure>

<p>จากผลข้างต้นพบว่าด้วยพฤติกรรมการซื้อฉลากของผู้ซื้อฉลาก N3<strong> ขณะที่เขียนบทความนี้</strong> เราสามารถหาเลขที่มีค่า Expectancy ที่เป็นบวกได้หลายเลขเลยนะ ถ้าดูในรูปก็คือบริเวณที่เป็นสีเขียวๆ เลขพวกนี้ส่วนใหญ่ก็คือเลขที่มียอดคนซื้อน้อยๆนั่นเอง ตัวอย่างเช่น</p>

<p><strong>ถ้าเราซื้อฉลาก N3 เลข 400 ที่มีค่า Expectancy เท่ากับ 6.30 จำนวน 1 ใบเป็นเงิน 20 บาท เราสามารถคาดหวังว่าจะได้เงินรางวัลเฉลี่ยกลับมาเท่ากับ 20 + 6.30 = 26.30 บาทนั่นเอง… 💰 กำไรเห็นๆ 💰</strong></p>

<p>ทีนี้ เพื่อไม่ให้ใครหาว่าเราเป็นสายพูดแต่ไม่ยอมลงเงินจริง ก็เลยกดรัวๆ 40 ใบ เลือกเฉพาะเลขที่ค่า Expectancy เป็นบวกมาทำคอนเทนต์ซะหน่อย คิดเป็นค่าเสียหายเบาๆ 800 บาทถ้วน 💸💸💸💸</p>

<figure class="long-image"><a href="/assets/blog/n3-expected-value/16.png"><img alt="รายการสลากตัวอย่างที่ใช้คำนวณ" decoding="async" height="4410" loading="lazy" src="/assets/blog/n3-expected-value/16.png" width="370"/></a></figure>

<figure><a href="/assets/blog/n3-expected-value/17.png"><img alt="ผลสลากงวดวันที่ 1 ธันวาคม 2567" decoding="async" height="1024" loading="lazy" src="/assets/blog/n3-expected-value/17.png" width="1024"/></a></figure>

<p>เมื่อถึงเวลาหวยออก ปรากฏว่า…</p>

<p>843 ……… ไม่มี<br/>834 ……… ไม่มี<br/>348 ……… ไม่มี<br/>384 ……… ไม่มี<br/>483 ……… ไม่มี<br/>438 ……… เอ๊ะ! มีนี่นา! 🎉 ได้รางวัลสามสลับหลัก 1,158 บาท!</p>

<p>เข้าเป๋าตังไป แคปรูปการ์ดทองมาโชว์ให้โลกรู้ทันที! 🎉✨ ตามประสาคนไม่เคยถูกหวย (เพราะปกติไม่ซื้อหวย) 😅</p>

<figure><a href="/assets/blog/n3-expected-value/18.png"><img alt="ตัวอย่างผลรางวัลในแอป" decoding="async" height="512" loading="lazy" src="/assets/blog/n3-expected-value/18.png" width="236"/></a></figure>

<p>สารภาพเลยว่าตอนแรกกะทำคอนเทนต์ว่า “ถูกหวยกิน” 😅 แต่โชคดีซะงั้น!</p>

<h2 id="section-5">สรุป</h2>

<p>การใช้สมการ Expectancy สามารถช่วยให้เราเห็นภาพเลขฉลาก N3 ที่น่าซื้อได้ชัดเจนขึ้น อย่างไรก็ดีก็ต้องพิจารณาพฤติกรรมการซื้อขายมาประกอบด้วยเพื่อจะได้วางกลยุทธ์การเข้าซื้อได้อย่างเหมาะสม</p>

<p>จากโครงสร้างรางวัลของฉลาก N3 ทำให้เราสามารถเลือกเลขที่มีโอกาสที่ดีในเชิงสถิติได้ เมื่อเทียบกับฉลาก L6 ที่ทุกเลขมี Expected Return เท่ากันที่ -40% แปลง่ายๆได้ว่า การซื้อ L6 ใบละ 80 บาท แต่คาดหวังผลรางวัลกลับมาเฉลี่ยได้แค่ 48 บาท ขาดทุนไป 32 บาทต่อใบแบบไม่ต้องลุ้นเลย!</p>

<figure><a href="/assets/blog/n3-expected-value/19.png"><img alt="ตารางจำนวนรางวัลและเงินรางวัลสลาก L6" decoding="async" height="550" loading="lazy" src="/assets/blog/n3-expected-value/19.png" width="730"/></a><figcaption>ราคาสลากกินแบ่งรัฐบาล ต่อ 1 ชุด = 1 ล้านใบ = 80 ล้านบาท</figcaption></figure>

<p>อย่างไรก็ตาม อยากชวนให้ทุกคนตระหนักว่า<strong>ระบบการพนันต่างๆนั้นถูกออกแบบมาให้เจ้ามือได้กำไร ส่วนผู้เล่นก็รับความเสี่ยงในฝั่งขาดทุน</strong>ไป</p>

<p>ถ้าคิดแบบเป็นเหตุเป็นผลแล้วเราไม่ควรคาดหวังว่าจะรวยจากการเสี่ยงโชคกับฉลาก N3 หรือ L6 กันมากเกินไป <strong>คิดซะว่าเล่นเพื่อความสนุกเหมือนกับการเดินเข้าคาสิโนเพื่อไปหาความบันเทิงดีกว่าคิดว่าจะต้องกำไร</strong> หลักสำคัญคือการควบคุมงบประมาณให้เหมาะสม เล่นอย่างมีสติแล้วยอมรับผลลัพธ์ที่ได้มา เพราะสุดท้ายมันก็คือเกมแห่งโชคชะตานั่นเอง 🍀🍪🎶</p>

<p>หวังว่าบทความนี้จะเป็นประโยชน์สำหรับทุกท่านที่สนใจเกี่ยวกับฉลาก L6 และ N3 นะครับ หากมีข้อผิดพลาดใดๆ สามารถแจ้งมาได้ เพราะความผิดพลาดเป็นเรื่องธรรมดา เราสามารถเรียนรู้ ปรับปรุงและแก้ไข(บทความ)ได้เสมอ 🤓</p>

<p>ขอจบบทความนี้ด้วยภาพสะท้อนปัญหาจากการพนันครับ 🫰</p>

<figure><a href="/assets/blog/n3-expected-value/20.jpg"><img alt="ภาพประกอบเรื่องผลกระทบจากการพนันจาก ThaiPublica" decoding="async" height="764" loading="lazy" src="/assets/blog/n3-expected-value/20.jpg" width="1024"/></a><figcaption><a href="https://thaipublica.org/2022/07/lotto-3-numbers-new-product-of-glo/">https://thaipublica.org/2022/07/lotto-3-numbers-new-product-of-glo/</a></figcaption></figure>

<h2 id="section-6">References</h2>

<ul><li><a href="https://www.glo.or.th/">https://www.glo.or.th/</a></li><li><a href="https://www.sanook.com/news/8800426/">https://www.sanook.com/news/8800426/</a></li></ul>
