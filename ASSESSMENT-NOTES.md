# Supervised assessments

Teachers manage multiple-choice and short written-answer questions with a 10–3600 second limit per question. Written answers use exact matching after Unicode normalization, whitespace normalization and case folding. Alternative accepted answers must be entered explicitly; mathematical equivalence and long essays are not automatically graded.

Students receive only the current question. An attempt stores a snapshot of the assessment, answers, deadlines, consent timestamp and activity events in Convex. Editing an assessment does not change an ongoing attempt. Each student has one attempt per assessment; there is currently no teacher reset/retake action.

The first browser blur, hidden-tab event or navigation away after the attempt starts submits the current entered answer and all saved answers and records a focus-loss cheating flag. Camera permission setup is excluded. The flag remains visible for teacher review. Requests are idempotent after completion. If a focus submission cannot reach the server, it is retained locally and retried on reconnection; server deadlines continue meanwhile. A website cannot detect every form of assistance on another device.

Head turns hide questions after a short sustained deviation. Returning to the screen restores access; question time continues. Camera access and a visible, forward-facing face are required to start. Camera setup consent explains live sharing and the strict focus rule before an attempt is created.

## Live supervision

The grid shows low-resolution JPEG camera images, approximately every 2.5 seconds, rather than continuous video. Images are held in the Express process memory, expire after at most about 30 seconds (15-second retention plus cleanup scheduling), and are never written to the database or disk. Teacher access requires ownership of the assessment or administrator status. Server restarts remove images; a multiple-instance deployment would need a shared transient relay or WebRTC/SFU service.

Manual termination requires a reason, preserves submitted answers and adds an audit event. Students receive the termination on their next save or heartbeat. Monitoring is not an automated determination that a student cheated. The strict focus flag is recorded separately from camera positioning.

Watermarks and copy/print/context-menu restrictions deter copying. Browsers cannot guarantee that operating-system screenshots or external cameras are blocked.

## AI and access

All AI HTTP routes require teacher or administrator access. AI drafts support choice, written and mixed assessments, per-question time suggestions and individual question reviews. Teachers review and save drafts. Guided website actions are restricted to teacher-workspace navigation and drafting controls; they cannot publish, delete, change permissions or end student attempts. Escape stops a running action sequence.

All database functions require an HMAC proof from the Express server, bound to the function, payload and expiry. Attempt operations also enforce owner identity. This closes direct access to answer keys, role assignments, settings and AI data through the public Convex endpoint.

## Coordinated rollout

These changes are local until a coordinated backend and web-server release is completed. Both deployments must have the same strong `PROFILE_WRITE_SECRET`. It now protects every server-to-database call, not just full-name edits. Updating only the database or only the web server would interrupt requests. Ensure the web-server secret is saved, prepare the matching web release, deploy the database, and immediately release the matching web server during a maintenance window. Do not use a development preview account as a production identity.

Validation: `node --test *.test.js`, offline bundling of Convex modules, JavaScript syntax checks and HTTP checks against the isolated local preview. Browser visual review and a real two-device camera test are still required before a production exam. Camera tests must use consenting participants.
