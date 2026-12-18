package main

import (
	"testing"

	"github.com/canonical/microcloud-cluster-manager/test/types"
)

var tests = []types.UnitTest{
	testRateLimitMiddleware_AllowsRequests,
	testRateLimitMiddleware_BlocksExcessiveRequests,
	testRateLimitMiddleware_MaxClients,
	testRateLimitMiddleware_BucketSizeAllowance,
	testRateLimitMiddleware_TokenRefill,
	testRateLimitMiddleware_CleanupLoop,
	testRateLimitMiddleware_ConcurrentLimitedRequests,
	testAuthorizor_CheckPermissions_AdminUser,
	testAuthorizor_CheckPermissions_NonAdminUser,
	testOIDCLogin_CallbackOnAnotherReplica,
	testOIDCLogin_IgnoresStaleLoginID,
	testClusterLink_RequiredPermissions_UnsupportedType,
	testClusterLink_RequirementsFor_SupportedTypes,
	testClusterLinkEdges_FindIdentity,
	testClusterLinks_ParseListScope,
	testClusterLinks_ParseSourceCluster,
	testClusterLinks_TargetIndex,
	testClusterLinks_FindReverseLinkByUUID,
	testReplicator_ValidateAction,
	testReplicator_Requirements,
	testReplicator_Paths,
	testReplication_Validate,
	testReplication_CheckSourceProject,
	testReplication_CheckSourceLink,
	testReplication_Requests,
	testReplication_OperationResult,
	testReplication_Paths,
	testReplication_CheckAPIExtensions,
	testReplication_CheckReplicaProject,
	testReplication_CheckLinkState,
	testReplicationSetUp_Success,
	testReplicationSetUp_ReusesEmptyReplicaProject,
	testReplicationSetUp_PreflightFailure,
	testReplicationSetUp_RollbackAfterAmbiguousReplicatorCreation,
	testReplicationSetUp_PromotionOutcome,
	testProject_Paths,
	testRequest_PathParams,
	testRequest_QueryParams,
	testOperation_Paths,
	testTunnel_CheckPermissions,
	testMtlsAuthenticator_CacheStartsExpired,
	testCertificatesCache_RebuildSkippedWhenFresh,
	testDatabase_StatusCheckHonoursContext,
	testDatabase_TransactionHonoursContext,
}

func TestUnit(t *testing.T) {
	// run tests
	for _, tt := range tests {
		testName, testFunc := tt()
		t.Run(testName, testFunc)
	}
}
