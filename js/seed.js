// Starter data so the app isn't empty on first open. Everything is editable/deletable.
import { uid } from './utils.js';

const it = (name, category, kind, qty, price, freq = 'monthly') => ({ id: uid(), name, category, kind, qty, price, freq, notes: '' });
const ing = (name, qty, unit, price) => ({ id: uid(), name, qty, unit, price });
const need = (name, qty, price, category = '', done = false) => ({ id: uid(), name, qty, price, category, done, notes: '' });

function iso(daysAgo) {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return d.toISOString().slice(0, 10);
}
function monthsFromNow(m, day = 1) {
  const d = new Date();
  d.setMonth(d.getMonth() + m, day);
  return d.toISOString().slice(0, 10);
}

export function seedState() {
  const normal = {
    id: uid(),
    name: 'Living normal',
    tier: 'normal',
    emoji: '🏡',
    income: 85000,
    notes: '',
    createdAt: new Date().toISOString(),
    items: [
      it('Rent', 'Housing', 'need', 1, 25000),
      it('Electricity tokens', 'Utilities', 'need', 4, 600),
      it('Water', 'Utilities', 'need', 1, 800),
      it('Garbage collection', 'Utilities', 'need', 1, 200),
      it('Home Wifi', 'Internet', 'need', 1, 2300),
      it('Cooking gas 13kg', 'Utilities', 'need', 1, 1300),
      it('Groceries & fruits', 'Groceries', 'need', 1, 340, 'daily'),
      it('Monthly shopping', 'Household', 'need', 1, 6500),
      it('Fuel & car security', 'Transport', 'need', 5, 700),
      it('Baby diapers', 'Kids', 'need', 2, 1150),
      it('Clinic visit', 'Health', 'need', 1, 500),
      it('Eating out', 'Entertainment', 'want', 2, 1200),
      it('Emergency fund', 'Savings', 'saving', 1, 5000),
      it('Car loan', 'Debt', 'debt', 1, 10000),
    ],
  };
  const lean = {
    ...normal,
    id: uid(),
    name: 'Living on a budget',
    tier: 'lean',
    emoji: '🌱',
    items: [
      it('Rent', 'Housing', 'need', 1, 25000),
      it('Electricity tokens', 'Utilities', 'need', 3, 600),
      it('Water', 'Utilities', 'need', 1, 600),
      it('Garbage collection', 'Utilities', 'need', 1, 200),
      it('Home Wifi (basic)', 'Internet', 'need', 1, 1000),
      it('Cooking gas 13kg', 'Utilities', 'need', 1, 1300),
      it('Groceries & fruits', 'Groceries', 'need', 1, 250, 'daily'),
      it('Monthly shopping', 'Household', 'need', 1, 4500),
      it('Fuel & car security', 'Transport', 'need', 3, 700),
      it('Baby diapers', 'Kids', 'need', 2, 1150),
      it('Emergency fund', 'Savings', 'saving', 1, 10000),
      it('Car loan', 'Debt', 'debt', 1, 10000),
    ],
  };
  const comfort = {
    ...normal,
    id: uid(),
    name: 'Living comfortably',
    tier: 'comfort',
    emoji: '✨',
    items: [
      it('Rent', 'Housing', 'need', 1, 25000),
      it('Electricity tokens', 'Utilities', 'need', 5, 600),
      it('Water', 'Utilities', 'need', 1, 1000),
      it('Garbage collection', 'Utilities', 'need', 1, 200),
      it('Fiber Wifi', 'Internet', 'need', 1, 3800),
      it('Cooking gas 13kg', 'Utilities', 'need', 1, 1300),
      it('Groceries & fruits', 'Groceries', 'need', 1, 450, 'daily'),
      it('Monthly shopping', 'Household', 'need', 1, 9000),
      it('Fuel & car security', 'Transport', 'need', 7, 700),
      it('Baby diapers', 'Kids', 'need', 2, 1150),
      it('Clinic visit', 'Health', 'need', 1, 500),
      it('Eating out', 'Entertainment', 'want', 4, 1500),
      it('Streaming & fun', 'Entertainment', 'want', 1, 1100),
      it('Emergency fund', 'Savings', 'saving', 1, 5000),
      it('Car loan', 'Debt', 'debt', 1, 10000),
    ],
  };

  const prices = {};
  const hist = (name, category, unit, points) =>
    (prices[name.toLowerCase()] = { name, category, unit, history: points.map(([d, p]) => ({ date: iso(d), price: p, note: '' })) });
  hist('Cooking gas 13kg', 'Utilities', 'refill', [[150, 1200], [60, 1250], [5, 1300]]);
  hist('Maize flour 2kg', 'Groceries', 'pack', [[120, 170], [40, 180], [3, 190]]);
  hist('Rice 1kg', 'Groceries', 'kg', [[100, 160], [2, 175]]);
  hist('Cooking oil 1L', 'Groceries', 'bottle', [[130, 330], [45, 310], [4, 300]]);
  hist('Sugar 1kg', 'Groceries', 'kg', [[90, 150], [2, 160]]);
  hist('Electricity tokens', 'Utilities', 'token', [[200, 550], [10, 600]]);
  hist('Home Wifi', 'Internet', 'month', [[300, 2300]]);

  const D = (name, emoji, slot, servings, ingredients) => ({ id: uid(), name, emoji, slot, servings, ingredients, extraCost: 0, notes: '' });
  const dishes = [
    D('Chai & bread', '☕', 'breakfast', 3, [ing('Milk 500ml', 1, 'pkt', 65), ing('Bread 400g', 0.5, 'loaf', 65), ing('Tea leaves', 0.05, 'pack', 70), ing('Sugar 1kg', 0.05, 'kg', 160)]),
    D('Uji (porridge)', '🥣', 'breakfast', 3, [ing('Uji flour 1kg', 0.25, 'pack', 150), ing('Sugar 1kg', 0.05, 'kg', 160), ing('Milk 500ml', 0.5, 'pkt', 65)]),
    D('Eggs & toast', '🍳', 'breakfast', 3, [ing('Eggs', 4, 'egg', 17), ing('Bread 400g', 0.5, 'loaf', 65), ing('Margarine', 0.1, 'tub', 160)]),
    D('Ugali & sukuma', '🥬', 'lunch', 3, [ing('Maize flour 2kg', 0.4, 'pack', 190), ing('Sukuma wiki', 2, 'bunch', 20), ing('Tomatoes', 3, 'pc', 10), ing('Onions', 1, 'pc', 10), ing('Cooking oil 1L', 0.05, 'bottle', 300)]),
    D('Rice & beans', '🍚', 'lunch', 3, [ing('Rice 1kg', 0.5, 'kg', 175), ing('Beans 1kg', 0.3, 'kg', 200), ing('Tomatoes', 2, 'pc', 10), ing('Cooking oil 1L', 0.04, 'bottle', 300)]),
    D('Chapati & ndengu', '🫓', 'dinner', 3, [ing('Wheat flour 2kg', 0.4, 'pack', 210), ing('Ndengu 1kg', 0.3, 'kg', 220), ing('Cooking oil 1L', 0.08, 'bottle', 300), ing('Onions', 1, 'pc', 10)]),
    D('Pilau', '🍛', 'dinner', 3, [ing('Rice 1kg', 0.6, 'kg', 175), ing('Beef', 0.5, 'kg', 650), ing('Pilau masala', 1, 'pkt', 30), ing('Onions', 2, 'pc', 10), ing('Cooking oil 1L', 0.05, 'bottle', 300)]),
    D('Githeri', '🫘', 'dinner', 3, [ing('Githeri mix 1kg', 0.5, 'kg', 140), ing('Tomatoes', 2, 'pc', 10), ing('Onions', 1, 'pc', 10), ing('Cooking oil 1L', 0.03, 'bottle', 300)]),
    D('Fruit bowl', '🍌', 'snack', 3, [ing('Bananas', 3, 'pc', 10), ing('Oranges', 2, 'pc', 20)]),
  ];
  const by = Object.fromEntries(dishes.map((d) => [d.name, d.id]));
  const pattern = [
    ['Chai & bread', 'Ugali & sukuma', 'Fruit bowl', 'Chapati & ndengu'],
    ['Uji (porridge)', 'Rice & beans', null, 'Githeri'],
    ['Chai & bread', 'Ugali & sukuma', 'Fruit bowl', 'Rice & beans'],
    ['Eggs & toast', 'Githeri', null, 'Chapati & ndengu'],
    ['Chai & bread', 'Rice & beans', 'Fruit bowl', 'Ugali & sukuma'],
    ['Eggs & toast', 'Chapati & ndengu', 'Fruit bowl', 'Pilau'],
    ['Uji (porridge)', 'Pilau', null, 'Githeri'],
  ];
  const menu = {
    id: uid(),
    name: 'Normal week',
    days: pattern.map(([b, l, s, d]) => ({ breakfast: by[b] || null, lunch: by[l] || null, snack: by[s] || null, dinner: by[d] || null })),
  };

  const goal = {
    id: uid(),
    title: 'Set up our new home',
    emoji: '🏡',
    color: 'teal',
    image: null,
    category: 'Home',
    description: 'Furnish and equip the new place, one room at a time.',
    why: 'A calm, comfortable home for the family.',
    priority: 'high',
    status: 'active',
    saved: 4000,
    createdAt: new Date().toISOString(),
    phases: [
      {
        id: uid(), name: 'Kitchen basics', status: 'doing', start: monthsFromNow(0, 1), end: monthsFromNow(1, 0), notes: '',
        needs: [need('2-burner gas cooker + regulator', 1, 5000, 'Kitchen', true), need('Microwave oven', 1, 9500, 'Kitchen'), need('Kitchen cabinet', 1, 12000, 'Kitchen')],
      },
      {
        id: uid(), name: 'Cozy living room', status: 'todo', start: monthsFromNow(1, 1), end: monthsFromNow(3, 0), notes: '',
        needs: [need('5x8 carpet', 1, 4000, 'Living'), need('43" TV', 1, 28500, 'Living'), need('Fluffy pillows', 3, 500, 'Living'), need('Door mat', 1, 500, 'Living')],
      },
      {
        id: uid(), name: 'Home office', status: 'todo', start: monthsFromNow(3, 1), end: monthsFromNow(5, 0), notes: '',
        needs: [need('Desk', 1, 5000, 'Office'), need('Monitor', 1, 6000, 'Office'), need('1TB SSD', 1, 7500, 'Office')],
      },
    ],
  };

  return {
    schema: 2,
    settings: { currency: 'KES', name: '', household: 3, theme: 'auto' },
    plans: [lean, normal, comfort],
    activePlanId: normal.id,
    months: {},
    prices,
    meals: { dishes, menus: [menu], activeMenuId: menu.id },
    goals: [goal],
    isSample: true,
    createdAt: new Date().toISOString(),
  };
}
