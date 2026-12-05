import { parseAbi } from "viem";

export const potAbi = parseAbi([
  "function balance() view returns (uint256)",
  "function owner() view returns (address)",
  "function agent() view returns (address)",
  "function cards(address) view returns (uint128 cap, uint64 periodStart, uint32 periodDays, bool active)",
  "function spent(address) view returns (uint128)",
  "function remaining(address) view returns (uint256)",
  "function allowed(address,address) view returns (bool)",
  "function paydayCap() view returns (uint128)",
  "function paydaySpent() view returns (uint128)",
  "function payees(address) view returns (bool)",
  "function requestOf(bytes32) view returns (address member, address to, uint128 amount, bytes32 memo, bool approved, bool executed)",
  "function spend(address member, address to, uint256 amount, bytes32 memo)",
  "function requestSpend(address member, address to, uint256 amount, bytes32 memo) returns (bytes32)",
  "function approve(bytes32 id)",
  "function retry(bytes32 id)",
  "function pay(address payee, uint256 amount, bytes32 memo)",
  "event Deposited(address indexed by, uint256 amount)",
  "event Spent(address indexed member, address indexed to, uint256 amount, bytes32 memo)",
  "event ApprovalRequested(bytes32 indexed id, address indexed member, address to, uint256 amount, bytes32 memo)",
  "event Approved(bytes32 indexed id, address indexed by)",
  "event Retried(bytes32 indexed id)",
  "event Paid(address indexed payee, uint256 amount, bytes32 memo)",
  "error OverCap()",
  "error NotOwner()",
  "error NotAgent()",
  "error VendorNotAllowed()",
  "error RequestExecuted()",
  "error RequestNotApproved()",
]);

export const erc20Abi = parseAbi([
  "function approve(address spender, uint256 amount) returns (bool)",
  "function transfer(address to, uint256 amount) returns (bool)",
  "function balanceOf(address) view returns (uint256)",
]);
