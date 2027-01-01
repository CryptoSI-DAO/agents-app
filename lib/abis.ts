// ABIs for the CryptoSI DAO agents-contracts suite.
// Source of truth: github.com/CryptoSI-DAO/agents-contracts (26/26 forge tests).
// Only the functions the app calls are included.

export const ERC20_ABI = [
  {
    type: "function",
    name: "approve",
    stateMutability: "nonpayable",
    inputs: [
      { name: "spender", type: "address" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [{ type: "bool" }],
  },
  {
    type: "function",
    name: "balanceOf",
    stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ type: "uint256" }],
  },
  {
    type: "function",
    name: "allowance",
    stateMutability: "view",
    inputs: [
      { name: "owner", type: "address" },
      { name: "spender", type: "address" },
    ],
    outputs: [{ type: "uint256" }],
  },
  {
    type: "function",
    name: "decimals",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "uint8" }],
  },
  {
    type: "function",
    name: "symbol",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "string" }],
  },
] as const;

export const FEE_ROUTER_ABI = [
  {
    type: "function",
    name: "crdd",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "address" }],
  },
  {
    type: "function",
    name: "payInETH",
    stateMutability: "payable",
    inputs: [
      { name: "router", type: "address" },
      { name: "safe", type: "address" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "payInCRDD",
    stateMutability: "nonpayable",
    inputs: [
      { name: "safe", type: "address" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "feeCrddAmount",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "uint256" }],
  },
  {
    type: "function",
    name: "isPaid",
    stateMutability: "view",
    inputs: [{ name: "safe", type: "address" }],
    outputs: [{ type: "bool" }],
  },
] as const;

export const AGENT_REGISTRY_ABI = [
  {
    type: "function",
    name: "createAgent",
    stateMutability: "nonpayable",
    inputs: [
      {
        name: "o",
        type: "tuple",
        components: [
          { name: "safe", type: "address" },
          { name: "name", type: "string" },
          { name: "mandateURI", type: "string" },
          { name: "agentKey", type: "address" },
          { name: "sessionExpiry", type: "uint64" },
          { name: "perTxCap", type: "uint256" },
          { name: "dailyCap", type: "uint256" },
          { name: "unrestricted", type: "bool" },
        ],
      },
    ],
    outputs: [{ name: "module", type: "address" }],
  },
  {
    type: "function",
    name: "getAgent",
    stateMutability: "view",
    inputs: [{ name: "safe", type: "address" }],
    outputs: [
      {
        name: "agent",
        type: "tuple",
        components: [
          { name: "name", type: "string" },
          { name: "mandateURI", type: "string" },
          { name: "agentKey", type: "address" },
          { name: "guardian", type: "address" },
          { name: "module", type: "address" },
          { name: "status", type: "uint8" },
          { name: "onboardedAt", type: "uint64" },
        ],
      },
    ],
  },
  {
    type: "function",
    name: "roster",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "address[]" }],
  },
] as const;

export const AGENT_SESSION_MODULE_ABI = [
  {
    type: "function",
    name: "unrestricted",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "bool" }],
  },
  {
    type: "function",
    name: "execute",
    stateMutability: "nonpayable",
    inputs: [
      { name: "target", type: "address" },
      { name: "value", type: "uint256" },
      { name: "data", type: "bytes" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "pause",
    stateMutability: "nonpayable",
    inputs: [],
    outputs: [],
  },
  {
    type: "function",
    name: "resume",
    stateMutability: "nonpayable",
    inputs: [],
    outputs: [],
  },
  {
    type: "function",
    name: "revoke",
    stateMutability: "nonpayable",
    inputs: [],
    outputs: [],
  },
  {
    type: "function",
    name: "rotateSession",
    stateMutability: "nonpayable",
    inputs: [
      { name: "sessionKey", type: "address" },
      { name: "expiresAt", type: "uint64" },
      { name: "perTxCap", type: "uint256" },
      { name: "dailyCap", type: "uint256" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "widenAllowTarget",
    stateMutability: "nonpayable",
    inputs: [
      { name: "target", type: "address" },
      { name: "selector", type: "bytes4" },
      { name: "agentSignature", type: "bytes" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "widenSession",
    stateMutability: "nonpayable",
    inputs: [
      { name: "sessionKey", type: "address" },
      { name: "expiresAt", type: "uint64" },
      { name: "perTxCap", type: "uint256" },
      { name: "dailyCap", type: "uint256" },
      { name: "agentSignature", type: "bytes" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "getSession",
    stateMutability: "view",
    inputs: [],
    outputs: [
      { name: "sessionKey", type: "address" },
      { name: "expiresAt", type: "uint64" },
      { name: "perTxCap", type: "uint256" },
      { name: "dailyCap", type: "uint256" },
      { name: "dailySpent", type: "uint256" },
      { name: "active", type: "bool" },
    ],
  },
  {
    type: "function",
    name: "pausedBy",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "uint8" }], // 0 None, 1 Guardian, 2 Dao
  },
  {
    type: "function",
    name: "revoked",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "bool" }],
  },
] as const;
