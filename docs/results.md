# Reading results

```
hero v1  finished 2026-12-18

  A   ━━━━━━━━━━━━━━━━━━──────   12.16%   181 of 1,489 people
  B   ━━━━━━━━━━━━━━━━━━━━━━━━   16.55%   250 of 1,511 people

  Goal               signup
  Difference         +4.39 points (95% interval +1.88 to +6.89)
  Odds B is better   over 99.9%
  Expected loss      under 0.01 points if you choose B
  Suggested          B

  Other goals        A        B   Odds B is better
  engaged       53.19%   56.98%                98%
```

`/ossia` on your site shows the same numbers:

<img src="./images/dashboard.png" width="760" alt="The results page at /ossia. It shows 1,489 people saw A and 1,511 saw B, signup rates of 12.16% and 16.55%, and suggests B.">

- **The bars** show how many people reached the goal. Both start at zero and use the same scale.
- **Difference** is B's rate minus A's. The interval shows how far off that could reasonably be. If it includes zero, there may be no difference, even when the odds favour one side.
- **Odds B is better** is how likely it is that B's real rate is higher. 50% means there's nothing between them.
- **Expected loss** is the price of being wrong: how much you would lose on average by choosing the leader, allowing for the chance that it's really worse.
- **Other goals** are there for context. They don't affect the suggestion.
- **Suggested** appears when a test has finished, has no warnings, and the odds are at least 95% either way. You can change that with [`confidence`](configuration.md).

## When there's no suggestion

You still have an answer. If the expected loss is small, neither choice will hurt you, so pick the one you prefer. If the interval is wide, the test couldn't tell. Try a bigger change, or a goal that more people reach.

## How long a test runs

A test takes on new people for 28 days, then waits 7 more so that the last of them have time to reach the goal. Early numbers jump around, and stopping when one looks good will often pick the wrong variant. That is why ossia waits for the end before suggesting anything.

To end one early, run `npx ossia stop hero`. The report will say that it was stopped. After you promote a variant, the report says which one you kept.

## How much traffic you need

This is how often a test finds a real improvement of a fifth, with 3,000 people:

| Rate today | An improvement to | Found |
| --- | --- | --- |
| 5% | 6% | 1 time in 3 |
| 20% | 24% | 5 times in 6 |
| 50% | 60% | Almost always |

When the variants are really the same, ossia still suggests one about 1 time in 10, split evenly between A and B. Raise `confidence` if a wrong choice would be costly.

Check your own numbers before you start:

```sh
npx ossia plan --people 3000 --rate 4.2%
```

## Warnings

**The split is uneven.** Half of your visitors should see each variant. When the numbers are too far apart to be chance, one variant is probably crashing, slow or blocked, so nothing is suggested. Fix it, then raise `version` to start again.

**Stopped early.** The numbers are likely to flatter whichever variant was ahead.
