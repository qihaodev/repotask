# OBEY Timeless Comments

## When to use

Use when writing, modifying, or reviewing comments and docstrings, especially during incremental implementation, bug fixes, and refactoring.

## Primary bias to correct

Comments are documentation of the current code, not a record of the task that produced it.

## Decision rules

- Write comments for future readers who have no knowledge of the current task, conversation, or development history.
- Describe current behavior, intent, constraints, invariants, and trade-offs rather than what was added, removed, replaced, or fixed.
- Explain why the code exists or behaves in a particular way when the reason is not evident from the code itself.
- Preserve historical context only when it explains a constraint or decision that remains relevant to the current implementation.
- Keep change narration, migration history, and task-specific explanations in commit messages, pull requests, or decision records.
- Keep comments and docstrings consistent with the current implementation. Remove stale, misleading, and redundant explanations.

## Trigger rules

- When a comment describes what changed, rewrite it to explain the current behavior or enduring rationale.
- When a comment refers to a conversation, task, previous implementation, or temporary development context, remove the reference unless it explains a lasting constraint.
- When a comment merely restates the code, improve the code's expressiveness or remove the comment.
- When modifying behavior, update or remove comments whose assumptions no longer hold.
- When a historical decision remains relevant, document the enduring reason rather than narrating the sequence of changes.

## Final checklist

- Can a reader understand the comments without knowing the current task or conversation?
- Do comments explain enduring intent and constraints rather than development history?
- Are comments and docstrings accurate for the current implementation?
- Would the comments remain meaningful after the current change is forgotten?
- Did change narration stay outside the source code?
