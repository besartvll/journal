module.exports = {
  preset: "ts-jest",
  testEnvironment: "node",
  roots: ["<rootDir>/src", "<rootDir>/test"],
  moduleNameMapper: {
    "^@jms/shared$": "<rootDir>/../../packages/shared/src",
    "^@jms/database$": "<rootDir>/../../packages/database/src",
    "^@jms/config$": "<rootDir>/../../packages/config/src",
  },
};
