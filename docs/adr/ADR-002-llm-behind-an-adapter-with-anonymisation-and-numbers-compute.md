# ADR-002. LLM behind an adapter, with anonymisation, and numbers computed by code

- Status: Accepted
- Date: December 2026
- Deciders: David Khamitskiy, Tairkhan Yermek, Yermakhan Khamitov

## Context and drivers

The analysis must use a strong model from the first lesson, but only anonymised text may leave the server (FR-7.6, NFR-4.2), the provider must be replaceable (FR-7.7) and the stage 2 fine-tuned model must plug in without code changes. Results must be reproducible.

## Options

| Option | Benefits | Drawbacks |
|---|---|---|
| Call one cloud vendor SDK directly | Fastest to write | Vendor lock-in; no place for anonymisation and schema checks |
| Local open model only | Data never leaves the server | Weaker without fine-tuning; needs a 24 GB GPU from day one |
| Adapter + anonymiser + JSON schema; index by rules in Go (chosen) | Swap cloud, local or fine-tuned by config; numbers reproducible | Extra layer; real names restored by the API |

## Decision and consequences

Every LLM answer is validated against a JSON schema with up to 3 retries (FR-7.5). The LLM proposes statuses with evidence; the index, colours and risk are calculated by the API from fixed formulas. Each report stores model and prompt version (FR-15.3).
