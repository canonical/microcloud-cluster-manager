import type { Locator, Page } from "@playwright/test";
import type { LxdApiResponse } from "types/apiResponse";
import type { McmClusterLink, McmClusterLinkList } from "types/cluster-link";
import { expect } from "../fixtures/test-extension";

export const visitClusterLinks = async (
  page: Page,
  cluster: string,
): Promise<void> => {
  await page.goto(`/ui/cluster/${cluster}/cluster-links`);
};

export const createClusterLink = async (
  page: Page,
  sourceCluster: string,
  targetCluster: string,
  { selectSource = false }: { selectSource?: boolean } = {},
): Promise<void> => {
  await page.getByRole("button", { name: "Create cluster link" }).click();
  if (selectSource) {
    await page
      .getByRole("combobox", { name: "Source cluster", exact: true })
      .selectOption(sourceCluster);
  } else {
    await expect(
      page.getByRole("textbox", { name: "Source", exact: true }),
    ).toHaveValue(sourceCluster);
  }

  await page
    .getByRole("combobox", { name: "Target cluster", exact: true })
    .selectOption(targetCluster);
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(
    page.getByText(`Created cluster link ${targetCluster}-link`),
  ).toBeVisible();
};

// Link names are only unique per source cluster, so match on both.
export const getClusterLinkRow = (
  page: Page,
  linkName: string,
  sourceCluster: string,
): Locator =>
  page.getByRole("row").filter({
    has: page
      .getByRole("link", { name: linkName, exact: true })
      .and(
        page.locator(
          `[href="/ui/cluster/${encodeURIComponent(sourceCluster)}/cluster-links"]`,
        ),
      ),
  });

export const editClusterLink = async (
  page: Page,
  linkName: string,
  sourceCluster: string,
): Promise<void> => {
  const row = getClusterLinkRow(page, linkName, sourceCluster);
  await row
    .getByRole("button", { name: `Edit cluster link ${linkName}` })
    .click();
  await page
    .getByRole("textbox", { name: "Description", exact: true })
    .fill("My link description");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(
    page.getByText(`Cluster link ${linkName} on ${sourceCluster} saved`),
  ).toBeVisible();
  await expect(row.getByText("My link description")).toBeVisible();
};

export const deleteClusterLinkOnSource = async (
  page: Page,
  linkName: string,
  sourceCluster: string,
): Promise<void> => {
  const row = getClusterLinkRow(page, linkName, sourceCluster);
  await row
    .getByRole("button", { name: `Delete cluster link ${linkName}` })
    .click();
  const dialog = page.getByRole("dialog", { name: "Delete cluster link" });
  await expect(
    dialog.getByText(`This will permanently delete cluster link ${linkName}.`),
  ).toBeVisible();

  // A newly created link can have its target cleanup option disabled.
  const cleanupLabel = "Delete links on both source and target cluster";
  const cleanupTarget = dialog.getByRole("checkbox", { name: cleanupLabel });
  const sourceOnly = dialog.getByText("Only this side of the link is removed.");
  await expect(cleanupTarget.or(sourceOnly)).toBeVisible();
  if ((await cleanupTarget.isVisible()) && (await cleanupTarget.isEnabled())) {
    await expect(cleanupTarget).toBeChecked();
    await dialog.getByText(cleanupLabel, { exact: true }).click();
    await expect(cleanupTarget).not.toBeChecked();
  }

  await dialog.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(
    page.getByText(`Deleted cluster link ${linkName}.`),
  ).toBeVisible();
  await expect(row).toHaveCount(0);
};

const clusterLinksUrl = "/1.0/cluster-links";

const listClusterLinks = async (
  page: Page,
  cluster: string,
): Promise<McmClusterLink[]> => {
  const response = await page.request.get(clusterLinksUrl, {
    params: { cluster },
  });
  await expect(response).toBeOK();
  const { metadata } =
    (await response.json()) as LxdApiResponse<McmClusterLinkList>;
  expect(metadata.errors).toEqual([]);
  return metadata.cluster_links;
};

// A pair of clusters can only have one link, so leftovers from a failed run
// or a previous retry must be removed before creating a new link.
export const deleteAllClusterLinks = async (
  page: Page,
  clusters: string[],
): Promise<void> => {
  for (const cluster of clusters) {
    for (const { link } of await listClusterLinks(page, cluster)) {
      const linkUrl = `${clusterLinksUrl}/${encodeURIComponent(link.name)}`;
      const withTargetCleanup = await page.request.delete(linkUrl, {
        params: { cluster, cleanupTarget: true },
      });
      if (!withTargetCleanup.ok()) {
        const sourceOnly = await page.request.delete(linkUrl, {
          params: { cluster },
        });
        await expect(sourceOnly).toBeOK();
      }
    }
  }
};

// Probe the link list because a registered tunnel may still be reconnecting.
export const waitForTunnel = async (
  page: Page,
  cluster: string,
): Promise<void> => {
  await expect(async () => {
    await listClusterLinks(page, cluster);
  }, `Waiting for the tunnel on ${cluster}`).toPass({ timeout: 120_000 });
};
