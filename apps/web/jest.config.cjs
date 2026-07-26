module.exports = {
  preset: "ts-jest",
  testEnvironment: "node",
  roots: ["<rootDir>/app", "<rootDir>/components", "<rootDir>/lib"],
  moduleNameMapper: {
    "^@jms/ui$": "<rootDir>/../../packages/ui/src/index.tsx",
    "^@jms/shared$": "<rootDir>/../../packages/shared/src",
  },
  transform: {
    "^.+\\.(ts|tsx)$": [
      "ts-jest",
      {
        tsconfig: {
          module: "CommonJS",
          jsx: "react-jsx",
          esModuleInterop: true,
          allowSyntheticDefaultImports: true,
        },
      },
    ],
  },
};
