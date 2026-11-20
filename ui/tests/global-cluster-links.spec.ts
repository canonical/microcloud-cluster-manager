import { expect, test } from "./fixtures/test-extension";
import {
  createClusterLink,
  deleteAllClusterLinks,
  deleteClusterLinkOnSource,
  editClusterLink,
  getClusterLinkRow,
  waitForTunnel,
} from "./helpers/cluster-links";
import {
  visitClusterList,
  tunnelCluster01,
  tunnelCluster02,
} from "./helpers/remote-clusters";

test("manage links across clusters through real tunnels", async ({ page }) => {
  const clusters = [tunnelCluster01, tunnelCluster02];
  await Promise.all([
    waitForTunnel(page, tunnelCluster01),
    waitForTunnel(page, tunnelCluster02),
  ]);
  await deleteAllClusterLinks(page, clusters);

  const linkName = `${tunnelCluster02}-link`;
  const reverseName = `${tunnelCluster01}-link`;

  try {
    await visitClusterList(page);
    const navigation = page.getByRole("link", {
      name: "Cluster links",
      exact: true,
    });
    await navigation.click();
    await expect(
      page.getByRole("heading", { name: "Cluster links", exact: true }),
    ).toBeVisible();

    await createClusterLink(page, tunnelCluster01, tunnelCluster02, {
      selectSource: true,
    });

    const sourceRow = getClusterLinkRow(page, linkName, tunnelCluster01);
    const reverseRow = getClusterLinkRow(page, reverseName, tunnelCluster02);
    await expect(sourceRow).toBeVisible();
    await expect(reverseRow).toBeVisible();

    const table = page.getByRole("grid", { name: "Cluster links" });
    const clusterSort = table.getByRole("button", {
      name: "Cluster",
      exact: true,
    });
    const groups = table.getByRole("row").filter({
      has: page.getByRole("button", { name: /^Collapse links on / }),
    });
    await clusterSort.click();
    await expect(
      groups.first().getByText(tunnelCluster01, { exact: true }),
    ).toBeVisible();
    await clusterSort.click();
    await expect(
      groups.first().getByText(tunnelCluster02, { exact: true }),
    ).toBeVisible();

    await table
      .getByRole("button", { name: `Collapse links on ${tunnelCluster01}` })
      .click();
    await expect(sourceRow).not.toBeVisible();
    await expect(reverseRow).toBeVisible();
    await table
      .getByRole("button", { name: `Expand links on ${tunnelCluster01}` })
      .click();
    await editClusterLink(page, linkName, tunnelCluster01);

    const search = "/ui/cluster-links?query=My+link+description";
    await page.goto(`${search}&link-type=public`);
    await expect(
      page.getByText("No cluster links found matching this search."),
    ).toBeVisible();
    await page.goto(`${search}&link-type=bidirectional`);
    await expect(sourceRow).toBeVisible();
    await expect(reverseRow).not.toBeVisible();

    await sourceRow.getByRole("link", { name: linkName, exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "Cluster link details" }),
    ).toBeVisible();
    await expect(sourceRow).toBeVisible();

    await navigation.click();
    await deleteClusterLinkOnSource(page, linkName, tunnelCluster01);
    await deleteClusterLinkOnSource(page, reverseName, tunnelCluster02);
  } finally {
    await deleteAllClusterLinks(page, clusters);
  }
});
