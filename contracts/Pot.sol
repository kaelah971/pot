// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

interface IERC20 {
    function balanceOf(address who) external view returns (uint256);
    function transfer(address to, uint256 amount) external returns (bool);
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
}

/// @title Pot
/// @notice One team's money, with cards the agent may spend from and a payday list.
///         The owner configures; the agent executes; nobody else moves funds.
/// @dev One Pot per team. Holds exactly one ERC-20 (cNGN on Celo mainnet).
contract Pot {
    /* ------------------------------------------------------------- errors */

    error NotOwner();
    error NotAgent();
    error Reentrant();
    error ZeroAddress();
    error ZeroAmount();
    error CardInactive();
    error VendorNotAllowed();
    error OverCap();
    error PayeeNotAllowed();
    error PaydayOverCap();
    error RequestExecuted();
    error RequestNotApproved();
    error TransferFailed();

    /* -------------------------------------------------------------- state */

    address public owner;
    address public agent;
    IERC20 public immutable token;

    uint256 private _lock = 1;

    struct Card {
        uint128 cap; // per period
        uint64 periodStart;
        uint32 periodDays;
        bool active;
    }

    struct Request {
        address member;
        address to;
        uint128 amount;
        bytes32 memo;
        uint64 createdAt;
        bool approved;
        bool executed;
    }

    mapping(address => Card) public cards;
    mapping(address => uint128) public spent;
    /// member => vendor => may pay
    mapping(address => mapping(address => bool)) public allowed;
    /// payday recipients
    mapping(address => bool) public payees;
    mapping(bytes32 => Request) private _requests;

    uint128 public paydayCap;
    uint64 public paydayPeriodStart;
    uint32 public paydayPeriodDays;
    uint128 public paydaySpent;

    uint256 public nonce;

    /* ------------------------------------------------------------- events */

    event Deposited(address indexed by, uint256 amount);
    event CardSet(address indexed member, uint128 cap, uint32 periodDays);
    event VendorSet(address indexed member, address indexed vendor, bool ok);
    event PayeeSet(address indexed payee, bool ok);
    event PaydayCapSet(uint128 cap, uint32 periodDays);
    event AgentSet(address indexed agent, bool active);
    event Spent(address indexed member, address indexed to, uint256 amount, bytes32 memo);
    event ApprovalRequested(bytes32 indexed id, address indexed member, address to, uint256 amount, bytes32 memo);
    event Approved(bytes32 indexed id, address indexed by);
    event Retried(bytes32 indexed id);
    event Paid(address indexed payee, uint256 amount, bytes32 memo);
    event PaidOut(address indexed by, uint256 amount);

    /* ------------------------------------------------------------ modifier */

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    modifier onlyAgent() {
        if (msg.sender != agent) revert NotAgent();
        _;
    }

    modifier nonReentrant() {
        if (_lock != 1) revert Reentrant();
        _lock = 2;
        _;
        _lock = 1;
    }

    /* ---------------------------------------------------------- constructor */

    constructor(address token_, address agent_) {
        if (token_ == address(0) || agent_ == address(0)) revert ZeroAddress();
        owner = msg.sender;
        agent = agent_;
        token = IERC20(token_);
        paydayPeriodDays = 30;
        emit AgentSet(agent_, true);
    }

    /* -------------------------------------------------------------- owner */

    function setAgent(address agent_) external onlyOwner {
        if (agent_ == address(0)) revert ZeroAddress();
        agent = agent_;
        emit AgentSet(agent_, true);
    }

    function revokeAgent() external onlyOwner {
        agent = address(0);
        emit AgentSet(address(0), false);
    }

    function setCard(address member, uint128 cap, uint32 periodDays) external onlyOwner {
        if (member == address(0)) revert ZeroAddress();
        cards[member] = Card({
            cap: cap,
            periodStart: uint64(block.timestamp),
            periodDays: periodDays,
            active: true
        });
        spent[member] = 0;
        emit CardSet(member, cap, periodDays);
    }

    function setCardActive(address member, bool active) external onlyOwner {
        cards[member].active = active;
    }

    function setVendor(address member, address vendor, bool ok) external onlyOwner {
        if (vendor == address(0)) revert ZeroAddress();
        allowed[member][vendor] = ok;
        emit VendorSet(member, vendor, ok);
    }

    function setPayee(address payee, bool ok) external onlyOwner {
        if (payee == address(0)) revert ZeroAddress();
        payees[payee] = ok;
        emit PayeeSet(payee, ok);
    }

    function setPaydayCap(uint128 cap, uint32 periodDays) external onlyOwner {
        paydayCap = cap;
        paydayPeriodDays = periodDays;
        paydayPeriodStart = uint64(block.timestamp);
        paydaySpent = 0;
        emit PaydayCapSet(cap, periodDays);
    }

    function approve(bytes32 id) external onlyOwner {
        Request storage r = _requests[id];
        if (r.executed) revert RequestExecuted();
        r.approved = true;
        emit Approved(id, msg.sender);
    }

    /* -------------------------------------------------------------- anyone */

    function deposit(uint256 amount) external nonReentrant {
        if (amount == 0) revert ZeroAmount();
        _safeTransferFrom(address(token), msg.sender, address(this), amount);
        emit Deposited(msg.sender, amount);
    }

    /* --------------------------------------------------------------- agent */

    /// @notice Spend inside the member's card. Reverts when out of policy.
    function spend(address member, address to, uint256 amount, bytes32 memo)
        external
        onlyAgent
        nonReentrant
    {
        if (amount == 0) revert ZeroAmount();
        if (amount > type(uint128).max) revert OverCap();
        Card storage c = _rollAndLoad(member);
        if (!allowed[member][to]) revert VendorNotAllowed();
        uint128 amt = uint128(amount);
        if (spent[member] + amt > c.cap) revert OverCap();
        spent[member] += amt;
        _safeTransfer(address(token), to, amount);
        emit Spent(member, to, amount, memo);
    }

    /// @notice Record a refused spend so the owner can approve it.
    function requestSpend(address member, address to, uint256 amount, bytes32 memo)
        external
        onlyAgent
        returns (bytes32 id)
    {
        if (amount == 0) revert ZeroAmount();
        id = keccak256(abi.encode(address(this), nonce++, member, to, amount, memo, block.timestamp));
        _requests[id] = Request({
            member: member,
            to: to,
            amount: uint128(amount),
            memo: memo,
            createdAt: uint64(block.timestamp),
            approved: false,
            executed: false
        });
        emit ApprovalRequested(id, member, to, amount, memo);
    }

    /// @notice Execute an owner-approved request exactly once.
    function retry(bytes32 id) external onlyAgent nonReentrant {
        Request storage r = _requests[id];
        if (r.executed) revert RequestExecuted();
        if (!r.approved) revert RequestNotApproved();
        r.executed = true; // effects before interaction
        _safeTransfer(address(token), r.to, r.amount);
        emit Retried(id);
    }

    /// @notice Payday: pay an allowlisted person, inside the run cap.
    function pay(address payee, uint256 amount, bytes32 memo) external onlyAgent nonReentrant {
        if (amount == 0) revert ZeroAmount();
        if (!payees[payee]) revert PayeeNotAllowed();
        _rollPayday();
        if (paydaySpent + uint128(amount) > paydayCap) revert PaydayOverCap();
        paydaySpent += uint128(amount);
        _safeTransfer(address(token), payee, amount);
        emit Paid(payee, amount, memo);
    }

    /* --------------------------------------------------------------- views */

    function requestOf(bytes32 id)
        external
        view
        returns (address member, address to, uint128 amount, bytes32 memo, bool approved, bool executed)
    {
        Request storage r = _requests[id];
        return (r.member, r.to, r.amount, r.memo, r.approved, r.executed);
    }

    function remaining(address member) external view returns (uint256) {
        Card storage c = cards[member];
        if (!c.active) return 0;
        if (block.timestamp >= uint256(c.periodStart) + uint256(c.periodDays) * 1 days) return c.cap;
        return c.cap > spent[member] ? c.cap - spent[member] : 0;
    }

    function balance() external view returns (uint256) {
        return token.balanceOf(address(this));
    }

    /* ------------------------------------------------------------ internal */

    function _rollAndLoad(address member) internal returns (Card storage c) {
        c = cards[member];
        if (!c.active) revert CardInactive();
        if (block.timestamp >= uint256(c.periodStart) + uint256(c.periodDays) * 1 days) {
            c.periodStart = uint64(block.timestamp);
            spent[member] = 0;
        }
    }

    function _rollPayday() internal {
        if (block.timestamp >= uint256(paydayPeriodStart) + uint256(paydayPeriodDays) * 1 days) {
            paydayPeriodStart = uint64(block.timestamp);
            paydaySpent = 0;
        }
    }

    /// @dev Tolerates tokens that return nothing (USDT-style) or false.
    function _safeTransfer(address t, address to, uint256 amount) internal {
        (bool ok, bytes memory data) =
            t.call(abi.encodeWithSelector(IERC20.transfer.selector, to, amount));
        if (!ok || (data.length != 0 && !abi.decode(data, (bool)))) revert TransferFailed();
    }

    function _safeTransferFrom(address t, address from, address to, uint256 amount) internal {
        (bool ok, bytes memory data) =
            t.call(abi.encodeWithSelector(IERC20.transferFrom.selector, from, to, amount));
        if (!ok || (data.length != 0 && !abi.decode(data, (bool)))) revert TransferFailed();
    }
}
