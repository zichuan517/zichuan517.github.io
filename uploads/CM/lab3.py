"""Reproduce the Lab 3 experiments with Python and NumPy.

Run this file to print the error tables and regenerate the trajectory data
used by report/main.tex.
"""

import math
from pathlib import Path

import numpy as np


SCALAR_METHODS = (
    "Forward Euler", "Backward Euler", "RK4", "Trapezoidal", "AM3", "BDF3"
)


def scalar_solutions(steps):
    """Solve y' = -15y + 1, y(0) = 1 on [0, 2] with all six methods."""
    if steps < 1:
        raise ValueError("steps must be positive")

    t = np.linspace(0, 2, steps + 1)
    z = -30 / steps
    # Evolve u = y - 1/15, so the right-hand side is -15u.
    u = np.empty((len(SCALAR_METHODS), steps + 1))
    u[:, 0] = 14 / 15
    forward, backward, rk4, trapezoidal, am3, bdf3 = u

    for n in range(steps):
        forward[n + 1] = (1 + z) * forward[n]
        backward[n + 1] = backward[n] / (1 - z)
        trapezoidal[n + 1] = (1 + z / 2) * trapezoidal[n] / (1 - z / 2)

        current = rk4[n]
        k1 = z * current
        k2 = z * (current + k1 / 2)
        k3 = z * (current + k2 / 2)
        k4 = z * (current + k3)
        rk4[n + 1] = current + (k1 + 2 * k2 + 2 * k3 + k4) / 6

    am3[1] = rk4[1]
    for n in range(1, steps):
        am3[n + 1] = ((12 + 8 * z) * am3[n] - z * am3[n - 1]) / (12 - 5 * z)

    bdf3[1:3] = rk4[1:3]
    for n in range(2, steps):
        bdf3[n + 1] = (18 * bdf3[n] - 9 * bdf3[n - 1] + 2 * bdf3[n - 2]) / (11 - 6 * z)

    return t, dict(zip(SCALAR_METHODS, u + 1 / 15))


def acceleration(x, y):
    """Evaluate the two components of the inverse-square acceleration."""
    radius = math.hypot(x, y)
    factor = -1 / radius**3
    return factor * x, factor * y


def forward_euler_step(x, y, px, py, h):
    fx, fy = acceleration(x, y)
    return x + h * px, y + h * py, px + h * fx, py + h * fy


def implicit_midpoint_step(x, y, px, py, h):
    # With a = q + hp/2, the midpoint m is parallel to a. Its radius r
    # satisfies r + (h/2)^2/r^2 = |a|. Start Newton at |a| for the larger root.
    ax, ay = x + h * px / 2, y + h * py / 2
    predictor_radius = math.hypot(ax, ay)
    h_squared_over_four = (h / 2)**2
    minimum_radius = (2 * h_squared_over_four)**(1 / 3)
    if predictor_radius <= 1.5 * minimum_radius:
        raise RuntimeError("Implicit midpoint has no regular large root at this step size")

    radius = predictor_radius
    for _ in range(20):
        term = h_squared_over_four / radius**2
        correction = (radius + term - predictor_radius) / (1 - 2 * term / radius)
        radius -= correction
        if abs(correction) <= 4 * math.ulp(radius):
            scale = radius / predictor_radius
            fx, fy = acceleration(scale * ax, scale * ay)
            next_px, next_py = px + h * fx, py + h * fy
            return x + h * (px + next_px) / 2, y + h * (py + next_py) / 2, next_px, next_py

    raise RuntimeError("Implicit midpoint Newton iteration did not converge")


def verlet_step(x, y, px, py, h):
    fx, fy = acceleration(x, y)
    half_px, half_py = px + h * fx / 2, py + h * fy / 2
    next_x, next_y = x + h * half_px, y + h * half_py
    next_fx, next_fy = acceleration(next_x, next_y)
    return next_x, next_y, half_px + h * next_fx / 2, half_py + h * next_fy / 2


def solve_orbit(step, h, duration=200):
    """Return positions and momenta at every time node, starting at periapsis."""
    if h <= 0 or duration <= 0:
        raise ValueError("h and duration must be positive")
    count = round(duration / h)
    if count < 1 or not math.isclose(count * h, duration, rel_tol=1e-13):
        raise ValueError("the time step must divide the integration interval")

    eccentricity = 0.6
    x, y = 1 - eccentricity, 0.0
    px, py = 0.0, math.sqrt((1 + eccentricity) / (1 - eccentricity))
    q = np.empty((count + 1, 2))
    p = np.empty_like(q)
    q[0], p[0] = (x, y), (px, py)
    for n in range(1, count + 1):
        x, y, px, py = step(x, y, px, py, h)
        q[n], p[n] = (x, y), (px, py)
    return q, p


def invariants(q, p):
    """Evaluate energy and angular momentum on the full trajectory."""
    x, y = q.T
    px, py = p.T
    energy = (px**2 + py**2) / 2 - 1 / np.hypot(x, y)
    angular_momentum = x * py - y * px
    return energy, angular_momentum


def scalar_experiment():
    print("Problem 1: maximum error on [0, 2]")
    print(f"{'N':>5} " + " ".join(f"{name:>14}" for name in SCALAR_METHODS))
    for exponent in range(3, 9):
        steps = 2**exponent
        t, solutions = scalar_solutions(steps)
        exact = (1 + 14 * np.exp(-15 * t)) / 15
        errors = [np.max(np.abs(y - exact)) for y in solutions.values()]
        print(f"{steps:5d} " + " ".join(f"{error:14.3e}" for error in errors))


def orbit_experiment():
    duration = 200
    print("\nProblem 2: maximum invariant deviations on [0, 200]")
    print(f"{'Method':<19} {'h':>10} {'max |H-H0|':>13} {'max |L-L0|':>13}")
    methods = (
        ("Forward Euler", forward_euler_step, 0.0005),
        ("Implicit midpoint", implicit_midpoint_step, 0.05),
        ("Stormer-Verlet", verlet_step, 0.05),
    )
    plot_step = 0.05
    plot_columns = [np.linspace(0, duration, round(duration / plot_step) + 1)]
    for name, step, base_h in methods:
        for refinement in (1, 2, 4):
            h = base_h / refinement
            q, p = solve_orbit(step, h, duration)
            energy, angular_momentum = invariants(q, p)
            energy_change = energy - energy[0]
            momentum_change = angular_momentum - angular_momentum[0]
            print(f"{name:<19} {h:10.6f} {np.max(np.abs(energy_change)):13.3e}"
                  f" {np.max(np.abs(momentum_change)):13.3e}")
            if refinement == 1:
                stride = round(plot_step / h)
                plot_columns.extend((q[::stride, 0].copy(), q[::stride, 1].copy(),
                                     energy_change[::stride].copy()))

    data_path = Path(__file__).resolve().parent / "report" / "figures" / "orbits.dat"
    data_path.parent.mkdir(parents=True, exist_ok=True)
    np.savetxt(
        data_path,
        np.column_stack(plot_columns),
        fmt="%.12g",
        header="t euler_x euler_y euler_dH mid_x mid_y mid_dH verlet_x verlet_y verlet_dH",
        comments="",
    )
    print(f"\nPlot data saved to {data_path}")


if __name__ == "__main__":
    scalar_experiment()
    orbit_experiment()
