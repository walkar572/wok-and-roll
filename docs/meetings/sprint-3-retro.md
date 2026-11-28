# Sprint 3 retrospective, Nov 20
Attended: Maksudbek, Guzal, Serhii

### Went well
- The full bill in all 5 countries, safe orders, a sales report by region (started early)
- Checkout with real totals, design handoff with all checkout states
- 21 automated checks in CI, 74 test cases, pricing matrix

### To improve
- Most PRs came on Thursday, too late for QA.
- 13 cards were waiting for QA on 24 Nov (6 in Ready for Test, 7 in Testing).
- One line in SecurityConfig blocked two PRs (#223, #224) for a day.
- A QA question on #144 waited too long (it was answered on 24 Nov).
- Bugs #200, #213 and #214 went to Done without QA.
- The milestones of #55, #56 and #57 were moved from Stage 3 to Stage 4 without a comment, moved back on 24 Nov, with a comment on each.

### Actions
- Wednesday 12:00: every Sprint 4 task shows a PR link (Draft is fine). A task with no PR goes on the cut list. Thursday 14:00: ready for review. Owner: Guzal.
- QA tests a card the same day it reaches Ready for Test. Owners: Asif, Khumoyunmirzo.
- A change to a shared file (SecurityConfig, migrations) goes first, in its own small PR. SecurityRulesTest checks every public path (#175). Owner: Abdulaziz.
- Questions on cards are answered the same day. Owners: everyone; Guzal checks at stand-up.
- Only QA moves a card to Done. Owner: Maksudbek.
- A milestone or sprint changes only with a comment and a Change Log line. Owner: Guzal.
