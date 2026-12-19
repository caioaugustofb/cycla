// A raiz do monorepo tem o React 18 da api; os pacotes de teste içados para lá precisam do React 19 do mobile.
module.exports = {
  preset: "jest-expo",
  setupFiles: ["<rootDir>/jest.setup.ts"],
  moduleNameMapper: {
    "^@/(.*)$": "<rootDir>/$1",
    "^(react|test-renderer)(/.*)?$": "<rootDir>/node_modules/$1$2",
  },
};
