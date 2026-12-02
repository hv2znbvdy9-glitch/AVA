"""Exact integer matrix reference implementation (not cryptography)."""
def shape(a):
    if not a or not a[0] or any(len(row) != len(a[0]) for row in a):
        raise ValueError("nonempty rectangular matrix required")
    if any(type(x) is not int for row in a for x in row):
        raise ValueError("integer entries required")
    return len(a), len(a[0])


def mm(a, b):
    if shape(a)[1] != shape(b)[0]:
        raise ValueError("incompatible matrix dimensions")
    return tuple(tuple(sum(u*v for u, v in zip(row, col)) for col in zip(*b)) for row in a)


def add(a, b):
    if shape(a) != shape(b):
        raise ValueError("incompatible matrix dimensions")
    return tuple(tuple(u+v for u, v in zip(row, other)) for row, other in zip(a, b))


def scale(a, k):
    return tuple(tuple(k*x for x in row) for row in a)


def identity(a):
    n, m = shape(a)
    if n != m:
        raise ValueError("square matrix required")
    return tuple(tuple(int(i == j) for j in range(n)) for i in range(n))


def calculate(a, x):
    i = identity(a)
    v = add(a, scale(i, 2))
    y = mm(a, mm(v, mm(a, x)))
    q = add(mm(mm(a, v), a), scale(i, 2))
    a2 = mm(a, a)
    p = add(add(mm(a2, a), scale(a2, 2)), scale(i, 2))
    return y, q, p
