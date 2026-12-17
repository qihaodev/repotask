# OBEY Minimum Effective Testing

## When to use

Use when adding, modifying, reviewing, or removing tests, especially when balancing regression protection against long-term maintenance cost.

## Primary bias to correct

More tests do not necessarily provide more confidence. Tests are maintained assets, not disposable evidence of completed work.

## Decision rules

- Maintain the smallest effective test suite that provides sufficient confidence. Consider defect risk, regression protection, execution cost, and long-term maintenance cost.
- Prioritize critical behavior, business invariants, security boundaries, data integrity, state transitions, and consequential failure modes.
- Require distinct regression protection from each test. Do not add tests merely because code, branches, or functions remain uncovered.
- Test observable behavior and stable contracts rather than internal structure, implementation details, or incidental interactions.
- Cover representative inputs, meaningful boundaries, and distinct failure modes instead of exhaustively enumerating equivalent cases.
- Choose the simplest test level that reliably detects the targeted defect. Do not require the same behavior to be tested at every layer.
- Prefer real implementations and lightweight substitutes over extensive mocking. Mock dependencies only when necessary to control cost, nondeterminism, or external effects.
- Assert meaningful outcomes rather than internal call sequences, invocation counts, or intermediate states unless they are part of the contract.
- Keep tests readable, deterministic, independent, and resilient to behavior-preserving refactoring.
- Keep fixtures, helpers, and test infrastructure proportional to the behavior being verified. Do not introduce abstractions merely to organize a growing test suite.
- Distinguish one-time verification from permanent regression protection. Use type checking, static analysis, builds, or temporary verification when they provide sufficient confidence.
- Treat coverage as a diagnostic, not a delivery target. Do not require new tests for every change or permanent regression tests for every defect.
- Remove or consolidate redundant, obsolete, and brittle tests without weakening essential regression protection.
- Stop adding tests when material risks are sufficiently protected and additional tests provide no meaningful increase in confidence.

## Trigger rules

- When considering a new test, identify the concrete defect it would detect and whether existing tests already protect against it.
- When code is trivial, delegates directly, or relies on established framework behavior, skip dedicated tests unless an important application contract remains unprotected.
- When multiple tests protect the same behavior, retain the smallest reliable set that covers the distinct failure modes.
- When a test fails after a behavior-preserving refactor, remove its dependency on implementation details before adapting it to the new structure.
- When testing requires extensive mocks, fixtures, or setup, reconsider the test boundary and choose a simpler verification approach.
- When fixing a bug, add or update a regression test if existing coverage is insufficient and recurrence presents a meaningful risk.
- When changing a critical contract, verify both the intended behavior and consequential failure paths.
- When additional tests are justified only by coverage, symmetry, or hypothetical scenarios, stop.
- When a test fails, investigate the underlying defect rather than weakening assertions or changing expectations merely to make it pass.

## Final checklist

- Do the tests protect meaningful behavior and material risks?
- Does each new test provide distinct regression protection?
- Did I choose the simplest reliable verification approach?
- Are tests independent of incidental implementation details?
- Did I avoid unnecessary mocks, fixtures, abstractions, and duplicate coverage?
- Can any test be removed or consolidated without weakening meaningful protection?
- Did I stop once sufficient confidence was established?
- Did I actually run the relevant tests or checks for this change?
