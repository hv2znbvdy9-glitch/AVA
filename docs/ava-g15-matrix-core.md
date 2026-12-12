# AVA G15 Matrix Core

The dependency-free G15 core provides deterministic checks for:

- matrix multiplication and vector application,
- the polynomial \(Q=A^3+2A^2+2I\),
- factorization with \(V=A+2I\),
- matrix inversion and numerical singularity checks,
- the commutator \(AB-BA\),
- bounded Euler simulation of the adaptive weight equation,
- equal-length synthetic signal comparison,
- and SHA-256 reproducibility checks.

The core is a mathematical prototype. It does not collect medical sensor data,
provide a medical diagnosis, or claim external effects on a system or person.

CLI:

```bash
npm run g15
node bin/cli.js --g15-matrix-core
node bin/cli.js g15-matrix-core
```
