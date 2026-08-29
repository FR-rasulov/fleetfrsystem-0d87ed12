# FleetWise Ops

Build a premium internal web application for a logistics fleet management department.

IMPORTANT:

Do NOT generate any demo/sample data

The system must start completely empty

Focus on clean architecture and premium UI/UX

Desktop-first, but fully responsive for mobile

CORE CONCEPT

This system manages service/repair cases for trucks and trailers.

A "case" represents an issue with a vehicle that needs to be tracked from start to completion.

The goal is to minimize manual work and create a structured, scalable system.

DATA STRUCTURE

Company

name (editable, required)

state (US)

MC (optional)

DOT (optional)

notes

supported_payment_methods (multi-select, not restrictive)

Agents

simple list of names

selectable in cases

no authentication system required

Vehicles

type (Truck / Trailer / Truck&Trailer)

unit number

linked to company

Case (MAIN ENTITY)

company (relation)

vehicle (relation)

driver name (text)

category (dropdown)

issue description (text)

status (dynamic workflow system)

agent (selectable)

case number (auto-generated)

open date (auto)

done date (auto when status = Done)

address (text)

responsible party (dropdown)

attachments (images and videos)

Payments

linked to case

amount

payment method (dropdown)

simple tracking only (no accounting logic)

Activity Log

automatic timeline of:

status changes

notes added

payments added

FEATURES

Create, edit, and manage cases

Dynamic status workflow system (user can define statuses)

Table view with filtering and sorting

Case detail view with:

structured information panel

timeline (like chat for notes and updates)

attachments (image/video upload before case is done)

payment section

Company management:

create/edit companies

view related cases

Agent selection dropdown in cases

AUTOMATION (LIGHT)

Auto-generate case number

Auto-set open date on creation

Auto-set done date when status becomes "Done"

Automatically log all actions in activity log

UI / UX DESIGN (CRITICAL)

Design must feel premium and modern, not generic.

Style inspiration:

Linear

Stripe dashboard

Modern logistics control panel

Requirements:

Clean layout with left sidebar navigation

Dark mode as default (with optional light mode)

Soft shadows, minimal borders

High-quality typography

Color-coded status indicators

Smooth interactions and transitions

Pages:

Dashboard (summary of cases)

Cases (main table view)

Case Detail (split layout with timeline)

Companies

Settings (for managing workflow statuses)

PERFORMANCE & STRUCTURE

Fast and responsive

Modular architecture

Scalable for future features

RESTRICTIONS

No demo data

No authentication system for now

No external integrations

No over-complicated logic

The system should feel like a professional internal tool used by a high-level logistics operations team.

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://fleetfrsystem.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/df82f6e8-d8f7-4ceb-8756-e06063e65a92).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
