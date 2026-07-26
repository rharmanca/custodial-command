module.exports = {
  ci: {
    collect: {
      url: ['http://127.0.0.1:5000/'],
      numberOfRuns: 3,
      settings: {
        preset: 'desktop',
        port: Number(process.env.LIGHTHOUSE_CHROME_PORT || 9224),
        skipAudits: ['is-on-https'],
      },
    },
    assert: {
      assertions: {
        'categories:performance': ['error', { minScore: 0.9 }],
        // Automated accessibility score target; this is not a certification claim.
        'categories:accessibility': ['error', { minScore: 0.95 }],
        'categories:best-practices': ['error', { minScore: 0.9 }],
        'categories:seo': ['error', { minScore: 0.9 }],
        'largest-contentful-paint': ['error', { maxNumericValue: 2500 }],
        'cumulative-layout-shift': ['error', { maxNumericValue: 0.1 }],
      },
    },
    upload: {
      target: 'filesystem',
      outputDir: './.lighthouseci',
    },
  },
};
