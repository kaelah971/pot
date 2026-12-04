// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {Pot} from "../contracts/Pot.sol";

/// @dev Test token with a switchable reentrancy hook on transfer. Used only by
///      the reentrancy case; normal tests leave it disarmed.
contract MockToken {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    Pot public pot;
    bool public reenter;
    address public reenterMember;
    address public reenterVendor;
    uint256 public reenterAmount;
    bool public reenterAttempted;
    bool public reenterSucceeded;

    function mint(address to, uint256 amount) external {
        balanceOf[to] += amount;
    }

    function approve(address spender, uint256 amount) external returns (bool) {
        allowance[msg.sender][spender] = amount;
        return true;
    }

    function transfer(address to, uint256 amount) external returns (bool) {
        _move(msg.sender, to, amount);

        if (reenter && msg.sender == address(pot)) {
            reenterAttempted = true;
            (bool ok, ) = address(pot).call(
                abi.encodeWithSelector(
                    Pot.spend.selector,
                    reenterMember,
                    reenterVendor,
                    reenterAmount,
                    bytes32("reenter")
                )
            );
            reenterSucceeded = ok;
        }
        return true;
    }

    function transferFrom(address from, address to, uint256 amount) external returns (bool) {
        uint256 allowed = allowance[from][msg.sender];
        require(allowed >= amount, "allowance");
        if (allowed != type(uint256).max) allowance[from][msg.sender] = allowed - amount;
        _move(from, to, amount);
        return true;
    }

    function _move(address from, address to, uint256 amount) internal {
        require(balanceOf[from] >= amount, "balance");
        balanceOf[from] -= amount;
        balanceOf[to] += amount;
    }

    function armReentry(Pot pot_, address member, address vendor, uint256 amount) external {
        pot = pot_;
        reenterMember = member;
        reenterVendor = vendor;
        reenterAmount = amount;
        reenter = true;
    }

    function attackSpend(address member, address vendor, uint256 amount) external {
        pot.spend(member, vendor, amount, bytes32("outer"));
    }
}

contract PotTest is Test {
    Pot internal pot;
    MockToken internal token;

    address internal owner = address(this);
    address internal agent = address(0xA9E7);
    address internal member = address(0xB0B);
    address internal vendor = address(0xDEAD);
    address internal payee = address(0xCAFE);

    uint256 internal constant UNIT = 1e6; // cNGN has 6 decimals
    uint128 internal constant CAP = 100 * 1e6;
    uint128 internal constant PAYDAY_CAP = 100 * 1e6;
    bytes32 internal constant MEMO = keccak256("memo");

    function setUp() public {
        token = new MockToken();
        pot = new Pot(address(token), agent);

        token.mint(owner, 1_000_000 * UNIT);
        token.approve(address(pot), type(uint256).max);
    }

    function _fund(uint256 amount) internal {
        pot.deposit(amount);
    }

    function _card() internal {
        pot.setCard(member, CAP, 30);
        pot.setVendor(member, vendor, true);
    }

    // 1. deposit increases balance and emits
    function testDepositIncreasesBalanceAndEmits() public {
        uint256 before = token.balanceOf(address(pot));

        vm.expectEmit(true, false, false, true, address(pot));
        emit Pot.Deposited(owner, 50 * UNIT);

        pot.deposit(50 * UNIT);

        assertEq(token.balanceOf(address(pot)), before + 50 * UNIT);
        assertEq(pot.balance(), before + 50 * UNIT);
    }

    // 2. spend inside cap succeeds, updates spent
    function testSpendInsideCapSucceeds() public {
        _fund(500 * UNIT);
        _card();

        vm.expectEmit(true, true, false, true, address(pot));
        emit Pot.Spent(member, vendor, 10 * UNIT, MEMO);

        vm.prank(agent);
        pot.spend(member, vendor, 10 * UNIT, MEMO);

        assertEq(pot.spent(member), 10 * UNIT);
        assertEq(pot.remaining(member), CAP - 10 * UNIT);
        assertEq(token.balanceOf(vendor), 10 * UNIT);
        assertEq(pot.balance(), 490 * UNIT);
    }

    // 3. spend over cap reverts OverCap
    function testSpendOverCapReverts() public {
        _fund(500 * UNIT);
        _card();

        vm.prank(agent);
        vm.expectRevert(Pot.OverCap.selector);
        pot.spend(member, vendor, uint256(CAP) + 1, MEMO);

        assertEq(pot.spent(member), 0);
        assertEq(token.balanceOf(vendor), 0);
    }

    // 4. spend to unlisted vendor reverts VendorNotAllowed
    function testSpendUnlistedVendorReverts() public {
        _fund(500 * UNIT);
        pot.setCard(member, CAP, 30);

        vm.prank(agent);
        vm.expectRevert(Pot.VendorNotAllowed.selector);
        pot.spend(member, vendor, 1 * UNIT, MEMO);
    }

    // 5. spend on inactive card reverts
    function testSpendInactiveCardReverts() public {
        _fund(500 * UNIT);
        _card();
        pot.setCardActive(member, false);

        vm.prank(agent);
        vm.expectRevert(Pot.CardInactive.selector);
        pot.spend(member, vendor, 1 * UNIT, MEMO);
    }

    // 6. spend from non-agent reverts
    function testSpendFromNonAgentReverts() public {
        _fund(500 * UNIT);
        _card();

        vm.prank(member);
        vm.expectRevert(Pot.NotAgent.selector);
        pot.spend(member, vendor, 1 * UNIT, MEMO);
    }

    // 7. period roll resets spent
    function testPeriodRollResetsSpent() public {
        _fund(500 * UNIT);
        pot.setCard(member, CAP, 1);
        pot.setVendor(member, vendor, true);

        vm.prank(agent);
        pot.spend(member, vendor, 60 * UNIT, MEMO);
        assertEq(pot.spent(member), 60 * UNIT);

        vm.warp(block.timestamp + 1 days);

        vm.prank(agent);
        pot.spend(member, vendor, 60 * UNIT, MEMO);

        assertEq(pot.spent(member), 60 * UNIT);
        assertEq(token.balanceOf(vendor), 120 * UNIT);
    }

    // 8. retry before approval reverts
    function testRetryBeforeApprovalReverts() public {
        _fund(500 * UNIT);
        _card();

        vm.prank(agent);
        bytes32 id = pot.requestSpend(member, vendor, 10 * UNIT, MEMO);

        vm.prank(agent);
        vm.expectRevert(Pot.RequestNotApproved.selector);
        pot.retry(id);
    }

    // 9. retry twice reverts
    function testRetryTwiceReverts() public {
        _fund(500 * UNIT);
        _card();

        vm.prank(agent);
        bytes32 id = pot.requestSpend(member, vendor, 10 * UNIT, MEMO);
        vm.prank(owner);
        pot.approve(id);

        vm.prank(agent);
        pot.retry(id);

        vm.prank(agent);
        vm.expectRevert(Pot.RequestExecuted.selector);
        pot.retry(id);

        assertEq(token.balanceOf(vendor), 10 * UNIT);
    }

    // 10. approve after execution reverts
    function testApproveAfterExecutionReverts() public {
        _fund(500 * UNIT);
        _card();

        vm.prank(agent);
        bytes32 id = pot.requestSpend(member, vendor, 10 * UNIT, MEMO);
        vm.prank(owner);
        pot.approve(id);
        vm.prank(agent);
        pot.retry(id);

        vm.prank(owner);
        vm.expectRevert(Pot.RequestExecuted.selector);
        pot.approve(id);
    }

    // 11. pay to unlisted payee reverts
    function testPayUnlistedPayeeReverts() public {
        _fund(500 * UNIT);
        pot.setPaydayCap(PAYDAY_CAP, 30);

        vm.prank(agent);
        vm.expectRevert(Pot.PayeeNotAllowed.selector);
        pot.pay(payee, 1 * UNIT, MEMO);
    }

    // 12. revokeAgent blocks the next spend
    function testRevokeAgentBlocksSpend() public {
        _fund(500 * UNIT);
        _card();
        pot.revokeAgent();

        vm.prank(agent);
        vm.expectRevert(Pot.NotAgent.selector);
        pot.spend(member, vendor, 1 * UNIT, MEMO);
    }

    // 13. reentrant token cannot double-spend
    function testReentrantTokenCannotDoubleSpend() public {
        MockToken reentrant = new MockToken();
        Pot reentrantPot = new Pot(address(reentrant), address(reentrant));

        reentrant.mint(owner, 1_000 * UNIT);
        reentrant.approve(address(reentrantPot), type(uint256).max);
        reentrantPot.deposit(500 * UNIT);

        reentrantPot.setCard(member, CAP, 30);
        reentrantPot.setVendor(member, vendor, true);
        reentrant.armReentry(reentrantPot, member, vendor, 10 * UNIT);

        reentrant.attackSpend(member, vendor, 10 * UNIT);

        assertTrue(reentrant.reenterAttempted());
        assertFalse(reentrant.reenterSucceeded());
        assertEq(reentrantPot.spent(member), 10 * UNIT);
        assertEq(reentrant.balanceOf(vendor), 10 * UNIT);
        assertEq(reentrantPot.balance(), 490 * UNIT);
    }

    // Extra payday coverage required by the two footguns in BUILD_PROMPT.
    function testPayRequiresPaydayCap() public {
        _fund(500 * UNIT);
        pot.setPayee(payee, true);

        vm.prank(agent);
        vm.expectRevert(Pot.PaydayOverCap.selector);
        pot.pay(payee, 1 * UNIT, MEMO);

        pot.setPaydayCap(PAYDAY_CAP, 30);
        vm.prank(agent);
        pot.pay(payee, 1 * UNIT, MEMO);

        assertEq(token.balanceOf(payee), 1 * UNIT);
        assertEq(pot.paydaySpent(), 1 * UNIT);
    }

    function testPayOverPaydayCapReverts() public {
        _fund(500 * UNIT);
        pot.setPayee(payee, true);
        pot.setPaydayCap(PAYDAY_CAP, 30);

        vm.prank(agent);
        pot.pay(payee, 100 * UNIT, MEMO);

        vm.prank(agent);
        vm.expectRevert(Pot.PaydayOverCap.selector);
        pot.pay(payee, 1 * UNIT, MEMO);

        assertEq(pot.paydaySpent(), 100 * UNIT);
    }

    function testPaydayPeriodRollResetsSpent() public {
        _fund(500 * UNIT);
        pot.setPayee(payee, true);
        pot.setPaydayCap(PAYDAY_CAP, 1);

        vm.prank(agent);
        pot.pay(payee, 60 * UNIT, MEMO);

        vm.warp(block.timestamp + 1 days);

        vm.prank(agent);
        pot.pay(payee, 60 * UNIT, MEMO);

        assertEq(pot.paydaySpent(), 60 * UNIT);
        assertEq(token.balanceOf(payee), 120 * UNIT);
    }

    // Step 5d: the agent must never be able to approve its own request.
    function testAgentCannotApproveRequest() public {
        _fund(500 * UNIT);
        _card();

        vm.prank(agent);
        bytes32 id = pot.requestSpend(member, vendor, 10 * UNIT, MEMO);

        vm.prank(agent);
        vm.expectRevert(Pot.NotOwner.selector);
        pot.approve(id);

        (,,,, bool approved,) = pot.requestOf(id);
        assertFalse(approved);
    }

    // The agent must not be able to undo its own revocation or rotate itself.
    function testAgentCannotRevokeOrRotateAgent() public {
        _fund(500 * UNIT);
        _card();

        vm.prank(agent);
        vm.expectRevert(Pot.NotOwner.selector);
        pot.revokeAgent();

        vm.prank(agent);
        vm.expectRevert(Pot.NotOwner.selector);
        pot.setAgent(address(0x1234));

        assertEq(pot.agent(), agent);
    }

    function testRequestAndRetrySucceedsOnce() public {
        _fund(500 * UNIT);
        _card();

        vm.prank(agent);
        bytes32 id = pot.requestSpend(member, vendor, 10 * UNIT, MEMO);

        vm.prank(owner);
        pot.approve(id);

        vm.prank(agent);
        pot.retry(id);

        (address m, address to, uint128 amount, bytes32 memo, bool approved, bool executed) =
            pot.requestOf(id);
        assertEq(m, member);
        assertEq(to, vendor);
        assertEq(amount, 10 * UNIT);
        assertEq(memo, MEMO);
        assertTrue(approved);
        assertTrue(executed);
        assertEq(token.balanceOf(vendor), 10 * UNIT);
    }
}
