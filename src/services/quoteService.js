const CURATED_QUOTES = [
  {
    text: 'Small daily improvements over time lead to stunning results.',
    author: 'Robin Sharma',
    tag: 'Consistency',
  },
  {
    text: 'Discipline is choosing between what you want now and what you want most.',
    author: 'Abraham Lincoln',
    tag: 'Focus',
  },
  {
    text: 'A goal properly set is halfway reached.',
    author: 'Zig Ziglar',
    tag: 'Planning',
  },
  {
    text: 'You do not rise to the level of your goals. You fall to the level of your systems.',
    author: 'James Clear',
    tag: 'Habits',
  },
  {
    text: 'Success is the sum of small efforts, repeated day in and day out.',
    author: 'Robert Collier',
    tag: 'Momentum',
  },
  {
    text: 'Action is the foundational key to all success.',
    author: 'Pablo Picasso',
    tag: 'Execution',
  },
  {
    text: 'Dream big, start small, act now.',
    author: 'Robin Sharma',
    tag: 'Initiative',
  },
  {
    text: 'What gets measured gets managed, and what gets scheduled gets done.',
    author: 'Peter Drucker',
    tag: 'Clarity',
  },
  {
    text: 'The secret of getting ahead is getting started.',
    author: 'Mark Twain',
    tag: 'Momentum',
  },
  {
    text: 'Perseverance is failing 19 times and succeeding the 20th.',
    author: 'Julie Andrews',
    tag: 'Resilience',
  },
  {
    text: 'Focus on being productive instead of busy.',
    author: 'Tim Ferriss',
    tag: 'Productivity',
  },
  {
    text: 'Your future is created by what you do today, not tomorrow.',
    author: 'Robert Kiyosaki',
    tag: 'Action',
  },
];

function getDailyQuote(date = new Date()) {
  const start = new Date(date.getFullYear(), 0, 0);
  const diff = date - start;
  const oneDay = 1000 * 60 * 60 * 24;
  const dayOfYear = Math.floor(diff / oneDay);
  const quote = CURATED_QUOTES[dayOfYear % CURATED_QUOTES.length];
  return {
    ...quote,
    date: date.toISOString().slice(0, 10),
  };
}

function getRandomQuote(excludeText = '') {
  const pool = CURATED_QUOTES.filter((q) => q.text !== excludeText);
  const chosen = pool[Math.floor(Math.random() * pool.length)] || CURATED_QUOTES[0];
  return {
    ...chosen,
    date: new Date().toISOString().slice(0, 10),
  };
}

module.exports = {
  CURATED_QUOTES,
  getDailyQuote,
  getRandomQuote,
};
