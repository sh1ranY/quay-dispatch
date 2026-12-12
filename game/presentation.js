export default {
  tutorial: {
    version: 1,
    goal: 'goal',
    steps: [
      { action: 'toggle-t1', prompt: 'first', confirm: 'confirm' },
      { action: 'commit', prompt: 'next', confirm: 'secondConfirm' },
    ],
  },
};
