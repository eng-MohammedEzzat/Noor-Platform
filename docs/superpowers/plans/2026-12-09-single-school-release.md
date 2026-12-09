# Single School Release Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans to implement this plan task by task.

**Goal:** Serve one configured school with local demo accounts and a reproducible production setup.

**Architecture:** Keep the existing school data model and routes. Restrict all school access through the configured UUID; simplify the frontend school screen; provide separate local demo and production bootstrap commands.

**Tech Stack:** React, Express, Prisma, PostgreSQL, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-09-single-school-release.md`

## Global constraints

- Never delete old school records during the conversion.
- Do not seed demo users or shared demo passwords in production.
- Preserve registration, access approval, teacher invitations, and existing classes.

## Tasks

1. Validate `PLATFORM_SCHOOL_ID` in production; filter school lists and deny direct access to other school IDs. Test all three boundaries.
2. Replace the school switcher, directory, and provision form with one school and its enrollment action. Verify mobile layout and enrollment flow.
3. Make the demo seed repeatable without a media prerequisite; add explicit school bootstrap for production, using a verified administrator. Document commands and credentials.
4. Run build, configuration, integration, and browser checks; report remaining deployment prerequisites accurately.
