# pulseboard

Real-time operations dashboard with SSE, SQLite time series, and dependency-free SVG charts

## About

# PulseBoard

A real-time operations dashboard with a dependency-free SVG chart, a live event log, SQLite time-series storage and a deterministic metric simulator.

## Problem it solves

Status pages often show static fake numbers. PulseBoard generates reproducible metrics, stores them, and pushes n

## Features

- Practical, runnable application or tool
- Well-structured and documented code
- Includes tests where applicable
- Real-world problem solving approach

## Tech Stack

Compatible with full-stack web, AI/data workflows, mobile apps, or systems/CLI tools.

## Quickstart

```bash
cd pulseboard
# Follow project-specific setup and running instructions
```

## License

MIT

---

<div align="center">

<a href="https://github.com/subhranshu28-tech/pulseboard">
  <img src="https://img.shields.io/badge/%E2%AD%90%20Star-pulseboard-22d3ee?style=for-the-badge&logo=nodedotjs&logoColor=black" alt="Star pulseboard"/>
</a>

</div>

<p align="center">
  <sub>⚡ Built as part of a portfolio of real-world projects across Full-Stack, AI/Data, Mobile, and Systems</sub>
</p>

## 🚀 How to Run

### Start the Application
npm start  # runs on port 3100, SSE stream at /api/events

### Seed/Initialize Data
npm run simulate -- 60  # prefill 60 deterministic samples

### Run Tests
npm test  # runs unit tests for aggregation, simulator, API