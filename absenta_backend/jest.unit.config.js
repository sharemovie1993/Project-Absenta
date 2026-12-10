/**
 * Fast, isolated Jest config for pure unit tests (no DB globalSetup, low memory via isolatedModules).
 * Usage: npx jest -c jest.unit.config.js
 */
module.exports = {
  testEnvironment: 'node',
  rootDir: '.',
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
  },
  transform: {
    '^.+\\.tsx?$': ['ts-jest', { isolatedModules: true }],
  },
  testMatch: [
    '<rootDir>/src/modules/attendance/helpers/__tests__/**/*.test.ts',
    '<rootDir>/src/modules/attendance/sesi-absensi/__tests__/**/*.test.ts',
    '<rootDir>/src/modules/attendance/staging/services/__tests__/**/*.test.ts',
    '<rootDir>/src/modules/dashboard/services/holistic/__tests__/**/*.test.ts',
    '<rootDir>/src/modules/dashboard/services/sub/__tests__/dashboard-action-hub-rapor-lock.test.ts',
    '<rootDir>/src/modules/dashboard/services/sub/__tests__/dashboard-action-hub-biodata.test.ts',
    '<rootDir>/src/modules/cooperative/audit/__tests__/**/*.test.ts',
    '<rootDir>/src/modules/academic/shared/__tests__/**/*.test.ts',
    '<rootDir>/src/modules/academic/siswa/services/helpers/__tests__/**/*.test.ts',
    '<rootDir>/src/modules/cbt/services/__tests__/cbt-complete-session-guard.test.ts',
    '<rootDir>/src/modules/rapor/services/**/__tests__/**/*.test.ts',
  ],
  clearMocks: true,
  restoreMocks: true,
  verbose: true,
};
