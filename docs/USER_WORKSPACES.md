# User Workspaces

All workspace routes require a restored authenticated session, an active assigned role for that workspace, and the workspace dashboard permission.

| Workspace       | Dashboard content                                                                   | Resource rule                           |
| --------------- | ----------------------------------------------------------------------------------- | --------------------------------------- |
| Administrator   | User states, role totals, login/email/job failures, PostgreSQL and Redis health     | Global administration                   |
| Editorial       | Submission, assignment, review, decision, and acceptance queues                     | Assigned journals                       |
| Handling Editor | Assigned manuscripts, invitations, reviews, recommendations, revisions              | Active editor assignments               |
| Reviewer        | Invitations, active/draft/due/overdue/completed reviews, certificates               | Active reviewer assignments             |
| Author          | Drafts, submissions, review/revision states, decisions, publication, communications | Creator or listed author                |
| Production      | Accepted, copyediting, proof, correction, ready, delayed, published queues          | Assigned journals and production stages |
| Audit           | Manuscript, review, communication, deadline, and audit history                      | Assigned journals; no write grants      |

Users with multiple active roles receive a selector in the authenticated header. The selection is persisted to their database session and restored without another login.
