# Responsive Guidelines

- **Global Overflow Safety** (`client/src/styles/index.css`): `box-sizing: border-box`, `html, body { max-width: 100%; overflow-x: hidden }`, `min-width: 0` on `main`.
- **Mobile Navigation**: `MobileBottomNav` (`64px` fixed bottom bar) + `More` `Drawer` exposing all 18 destinations.
- **Tables**: `DataTable` renders `<table>` on desktop and action-preserving stacked cards on mobile.
