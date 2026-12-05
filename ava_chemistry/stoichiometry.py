"""AVA-01610-15769: theoretical stoichiometry, no laboratory execution."""
from decimal import Decimal, localcontext
import argparse
import json
import unittest

AVOGADRO = Decimal('6.02214076e23')


def value(x, *, positive=False):
    v = Decimal(str(x))
    if not v.is_finite() or v < 0 or (positive and v == 0):
        raise ValueError('Expected finite positive' if positive else 'Expected finite nonnegative value')
    return v


def moles(mass_g, molar_mass_g_mol):
    return value(mass_g) / value(molar_mass_g_mol, positive=True)


def particles(amount_mol):
    return value(amount_mol) * AVOGADRO


def mass(amount_mol, molar_mass_g_mol):
    return value(amount_mol) * value(molar_mass_g_mol, positive=True)


def molar_mass(mass_g, amount_mol):
    return value(mass_g) / value(amount_mol, positive=True)


def concentration(amount_mol, volume_l):
    return value(amount_mol) / value(volume_l, positive=True)


def balance(initial, matrix, extent):
    """Signed stoichiometric coefficients, nonnegative forward extents (mol)."""
    n = [value(x) for x in initial]
    e = [value(x) for x in extent]
    if len(n) != len(matrix) or any(len(row) != len(e) for row in matrix):
        raise ValueError('Incompatible matrix dimensions')
    s = [[Decimal(str(x)) for x in row] for row in matrix]
    if any(not x.is_finite() for row in s for x in row):
        raise ValueError('Nonfinite coefficient')
    result = [a + sum((b*c for b,c in zip(row,e)), Decimal(0)) for a,row in zip(n,s)]
    if any(x < 0 for x in result):
        raise ValueError('Reaction extent exceeds available material')
    return result


class SelfTest(unittest.TestCase):
    def test_moles(self): self.assertEqual(moles('18.015','18.015'),1)
    def test_particles(self): self.assertEqual(particles(1),Decimal('6.02214076e23'))
    def test_mass(self): self.assertEqual(mass(2,'18.015'),Decimal('36.030'))
    def test_molar_mass(self): self.assertEqual(molar_mass('36.030',2),Decimal('18.015'))
    def test_concentration(self): self.assertEqual(concentration('0.5',2),Decimal('0.25'))
    def test_balance(self): self.assertEqual(balance([2,1,0],[[-2],[-1],[2]],[1]),[0,0,2])
    def test_invalid_denominator(self):
        with self.assertRaises(ValueError): moles(1,0)
    def test_invalid_extent(self):
        with self.assertRaises(ValueError): balance([2,1,0],[[-2],[-1],[2]],[2])
    def test_invalid_shape(self):
        with self.assertRaises(ValueError): balance([2,1],[[-2]],[1])
    def test_nonfinite(self):
        with self.assertRaises(ValueError): particles('NaN')


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--mass-g', default='18.015')
    p.add_argument('--molar-mass', default='18.015')
    p.add_argument('--selftest', action='store_true')
    args = p.parse_args()
    if args.selftest:
        unittest.main(argv=['stoichiometry'], verbosity=2)
    else:
        with localcontext() as ctx:
            ctx.prec = 34
            n = moles(args.mass_g, args.molar_mass)
            print(json.dumps({'project':'AVA-01610-15769','scope':'theoretical_calculation','mass_g':str(value(args.mass_g)),'molar_mass_g_mol':str(value(args.molar_mass, positive=True)),'amount_mol':str(n),'particles':str(particles(n)),'experiment_performed':False},indent=2))
