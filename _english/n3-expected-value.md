---
redirect_from: /en/blog/n3-expected-value/
title: "Exploring the expected value of Thailand’s N3 lottery"
description: "A historical probability exercise with Python and sales figures for the draw on 1 December 2024."
---

<details class="contents">
  <summary>Contents</summary>
  <ul>
    <li><a href="#section-1">What was N3?</a></li>
    <li><a href="#section-2">Expected value per ticket</a></li>
    <li><a href="#section-4">Working through the December 2024 example</a></li>
    <li><a href="#section-5">What the calculation leaves out</a></li>
    <li><a href="#section-6">References</a></li>
  </ul>
</details>

A conversation about N3 got me curious. With a shared prize pool, what happens to the expected payout when some numbers attract many more tickets than others? I used figures from the December 2024 draw to explore that question.

<h2 id="section-1">What was N3?</h2>

My first association with N3 was a station in Bangkok.

<figure><a href="/assets/blog/n3-expected-value/01.png"><img alt="Victory Monument station on the BTS, also known as N3" decoding="async" height="273" loading="lazy" src="/assets/blog/n3-expected-value/01.png" width="1024"/></a><figcaption>Victory Monument station on the BTS, also known as N3</figcaption></figure>

Here I mean the three-digit lottery. In the example, one ticket cost 20 baht and represented a number from 000 to 999. Many people could hold the same number, so the payout per winning ticket depended on how many tickets shared the prize.

<figure><a href="/assets/blog/n3-expected-value/02.jpg"><img alt="A three-digit N3 ticket" decoding="async" height="473" loading="lazy" src="/assets/blog/n3-expected-value/02.jpg" width="900"/></a></figure>
<figure><a href="/assets/blog/n3-expected-value/03.jpg"><img alt="The four prize categories" decoding="async" height="1024" loading="lazy" src="/assets/blog/n3-expected-value/03.jpg" width="1024"/></a></figure>
<figure><a href="/assets/blog/n3-expected-value/04.png"><img alt="How the prize pool was divided in the example" decoding="async" height="770" loading="lazy" src="/assets/blog/n3-expected-value/04.png" width="972"/></a></figure>

The model used 60% of sales as the total prize pool. The exact three-digit match and the rearranged digits each received 30% of that pool, the two-digit match received 39%, and the remaining 1% went to a special prize.

<figure><a href="/assets/blog/n3-expected-value/05.png"><img alt="An introduction to the expected-value calculation" decoding="async" height="480" loading="lazy" src="/assets/blog/n3-expected-value/05.png" width="478"/></a></figure>

<h2 id="section-2">Expected value per ticket</h2>

For each prize, multiply the probability of receiving it by the amount paid to a winning ticket. Add the contributions, then subtract the price of a ticket. The result is a modelled average across repeated draws.

<h3 id="section-3">What goes into the calculation?</h3>

The model needs the size of the pool and the number of tickets sharing each category. Repeated digits change the number of distinct arrangements.

<figure><a href="/assets/blog/n3-expected-value/06.png"><img alt="Probabilities used in the four prize categories" decoding="async" height="576" loading="lazy" src="/assets/blog/n3-expected-value/06.png" width="1024"/></a></figure>

For three different digits, there are six arrangements. Removing the exact match leaves five other arrangements.

<figure><a href="/assets/blog/n3-expected-value/07.png"><img alt="Equation for three distinct digits" decoding="async" height="34" loading="lazy" src="/assets/blog/n3-expected-value/07.png" width="1024"/></a><figcaption>Equation for three distinct digits</figcaption></figure>

For 044 the possible orders are 044, 404 and 440. Once the exact match is removed, only two arrangements remain.

<figure><a href="/assets/blog/n3-expected-value/08.png"><img alt="Equation for two matching digits" decoding="async" height="57" loading="lazy" src="/assets/blog/n3-expected-value/08.png" width="1024"/></a><figcaption>Equation for two matching digits</figcaption></figure>

With three identical digits, no different arrangement exists. The model drops that term.

<figure><a href="/assets/blog/n3-expected-value/09.png"><img alt="Equation for three identical digits" decoding="async" height="39" loading="lazy" src="/assets/blog/n3-expected-value/09.png" width="971"/></a><figcaption>Equation for three identical digits</figcaption></figure>

<h2 id="section-4">Working through the December 2024 example</h2>

The sales screen gave a snapshot of how tickets were distributed. These figures could change before sales closed.

<figure><a href="/assets/blog/n3-expected-value/10.jpg"><img alt="Ticket details in the application" decoding="async" height="409" loading="lazy" src="/assets/blog/n3-expected-value/10.jpg" width="728"/></a></figure>
<figure><a href="/assets/blog/n3-expected-value/11.png"><img alt="Sales and prize information used in the example" decoding="async" height="958" loading="lazy" src="/assets/blog/n3-expected-value/11.png" width="928"/></a><figcaption>Sales and prize information used in the example</figcaption></figure>

Here is the original Python experiment.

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

<figure><a href="/assets/blog/n3-expected-value/12.png"><img alt="First set of figures for the 1 December 2024 draw" decoding="async" height="573" loading="lazy" src="/assets/blog/n3-expected-value/12.png" width="1024"/></a><figcaption>First set of figures for the 1 December 2024 draw</figcaption></figure>
<figure><a href="/assets/blog/n3-expected-value/13.png"><img alt="Second set of figures for that draw" decoding="async" height="594" loading="lazy" src="/assets/blog/n3-expected-value/13.png" width="1024"/></a><figcaption>Second set of figures for that draw</figcaption></figure>
<figure><a href="/assets/blog/n3-expected-value/14.png"><img alt="Third set of figures for that draw" decoding="async" height="594" loading="lazy" src="/assets/blog/n3-expected-value/14.png" width="1024"/></a><figcaption>Third set of figures for that draw</figcaption></figure>
<figure><a href="/assets/blog/n3-expected-value/15.png"><img alt="Calculated expected values at the time of the snapshot" decoding="async" height="590" loading="lazy" src="/assets/blog/n3-expected-value/15.png" width="917"/></a><figcaption>Calculated expected values at the time of the snapshot</figcaption></figure>

For example, the estimated net value of 400 was 6.30 baht at one point in that sample. The corresponding modelled average payout was 26.30 baht before subtracting the ticket price. The single draw had its own outcome, shown below.

<figure class="long-image"><a href="/assets/blog/n3-expected-value/16.png"><img alt="Tickets in the historical example" decoding="async" height="4410" loading="lazy" src="/assets/blog/n3-expected-value/16.png" width="370"/></a></figure>
<figure><a href="/assets/blog/n3-expected-value/17.png"><img alt="Results on 1 December 2024" decoding="async" height="1024" loading="lazy" src="/assets/blog/n3-expected-value/17.png" width="1024"/></a></figure>
<figure><a href="/assets/blog/n3-expected-value/18.png"><img alt="Example of the result shown in the app" decoding="async" height="512" loading="lazy" src="/assets/blog/n3-expected-value/18.png" width="236"/></a></figure>

<h2 id="section-5">What the calculation leaves out</h2>

One draw cannot establish that the model works over time. Changes in sales can change a projected payout, and a ticket can still lose its entire price. The comparison with L6 highlights how the prize structure changes the arithmetic.

<figure><a href="/assets/blog/n3-expected-value/19.png"><img alt="Prize counts and payouts for L6" decoding="async" height="550" loading="lazy" src="/assets/blog/n3-expected-value/19.png" width="730"/></a><figcaption>Prize counts and payouts for L6</figcaption></figure>
<figure><a href="/assets/blog/n3-expected-value/20.jpg"><img alt="ThaiPublica illustration on the impact of gambling" decoding="async" height="764" loading="lazy" src="/assets/blog/n3-expected-value/20.jpg" width="1024"/></a><figcaption>ThaiPublica illustration on the impact of gambling</figcaption></figure>

<h2 id="section-6">References</h2>

- [ThaiPublica on the three-digit lottery](https://thaipublica.org/2022/07/lotto-3-numbers-new-product-of-glo/)
- [Government Lottery Office](https://www.glo.or.th/)
- [Sanook coverage](https://www.sanook.com/news/8800426/)
