# ML Research Agent

## Platform

Web workspace for desktop demonstrations, with layouts that also support phones and tablets.

## Product

The workspace gives students, reviewers, and developers a way to submit a research question, follow parallel research tasks, and read a sourced report. The Machine Learning dashboard documents the planned classification stage and lets reviewers distinguish demonstration inputs from evaluation artifacts that are still missing.

## Source of truth

The Python pipeline currently uses an LLM to plan questions and assign roles, Deep Agents with concurrency capped at two, Tavily for web search, and a Research Lead to combine results and write reports. The README describes Jina embeddings and topic classification. The checked-out source contains neither integration nor an evaluation dataset, trained model, or metric export.

## Experience commitments

Use Vietnamese for task copy and the requested English navigation labels. Make the question the first action. Keep run identifiers and data provenance visible across the workspace, workflow, and report. Mark simulated processing and sample citations throughout. Keep the interface restrained and suited to inspecting evidence.
