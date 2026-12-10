# FinOps health heuristic

`GET /api/finops-score` returns six dimensions and their arithmetic mean.

The label is **project-specific heuristic**. It is not an industry FinOps score, and a higher number is not a certification.

| Dimension | What raises the score |
|-----------|------------------------|
| Visibility | Fresh billing data, and a current-month cost above zero |
| Allocation | Share of month-to-date net cost that has environment, team, and application. Blank values stay UNALLOCATED |
| Optimization | Estimated remaining waste compared with month-to-date cost. Realized savings are not treated as waste |
| Governance | Policy checks. A pass is full credit, a warning is half, and a violation is none |
| Forecasting | A 30-day range. More historical days raise the score. The range stays an estimate |
| Automation | 25 points each for recommendations, an audit log, a verified saving, and a recorded resource schedule. Impactful actions stay manual |

The overview card shows the same label and the basis for each dimension.
