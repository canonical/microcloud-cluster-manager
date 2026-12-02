import type { FC, FormEventHandler, ReactNode } from "react";
import { Form, Input, RadioInput } from "@canonical/react-components";
import type { FieldInputProps } from "formik";
import PanelSection from "components/PanelSection";
import ResourceIcon from "components/ResourceIcon";
import ClusterLinkTargetCheckbox from "components/cluster-links/ClusterLinkTargetCheckbox";
import ClusterLinkName from "pages/clusters/ClusterLinkName";
import type { ClusterLinkType } from "types/cluster-link";
import { getLinkIconType, LINK_TYPES } from "util/clusterLinkTypes";

type Props = {
  sourceClusterName: string;
  type: ClusterLinkType;
  name: string;
  descriptionField: FieldInputProps<string>;
  disabled: boolean;
  onSubmit: FormEventHandler<HTMLFormElement>;
  children?: ReactNode;
} & (
  | {
      mode: "create";
      onTypeChange: (type: ClusterLinkType) => void;
      sourceSelector?: ReactNode;
      targetSelector: ReactNode;
      addressControls?: ReactNode;
      targetClusterName?: never;
      updateBothUnavailableReason?: never;
      applyDescriptionToBoth?: never;
      onApplyDescriptionToBothChange?: never;
    }
  | {
      mode: "edit";
      targetClusterName: string;
      updateBothUnavailableReason?: string;
      applyDescriptionToBoth: boolean;
      onApplyDescriptionToBothChange: () => void;
      onTypeChange?: never;
      sourceSelector?: never;
      targetSelector?: never;
      addressControls?: never;
    }
);

const ClusterLinkForm: FC<Props> = ({
  sourceClusterName,
  type,
  name,
  descriptionField,
  disabled,
  onSubmit,
  children,
  mode,
  onTypeChange,
  sourceSelector,
  targetSelector,
  addressControls,
  targetClusterName,
  updateBothUnavailableReason,
  applyDescriptionToBoth,
  onApplyDescriptionToBothChange,
}) => {
  const linkType = LINK_TYPES.find((linkType) => linkType.value === type);

  return (
    <Form onSubmit={onSubmit} className="form">
      {mode === "create" && <Input type="submit" hidden value="Hidden input" />}
      <PanelSection header="Link type" isFirst>
        {mode === "create" ? (
          <div className="cluster-link-types cluster-link-types--radio-buttons">
            {LINK_TYPES.map((linkType) => (
              <RadioInput
                key={linkType.value}
                name="type"
                label={linkType.label}
                help={linkType.description}
                checked={type === linkType.value}
                disabled={disabled}
                onChange={() => {
                  onTypeChange(linkType.value);
                }}
              />
            ))}
          </div>
        ) : (
          <div className="cluster-link-type-summary">
            <p className="link-type-label">{linkType?.label ?? type}</p>
            {linkType && (
              <p className="p-form-help-text">{linkType.description}</p>
            )}
          </div>
        )}
      </PanelSection>
      <PanelSection header="Details">
        <div className="cluster-link-endpoints">
          {sourceSelector ?? (
            <Input
              type="text"
              label="Source"
              value={sourceClusterName}
              readOnly
            />
          )}
          <span className="cluster-link-endpoints__arrow" aria-hidden="true">
            <ResourceIcon type={getLinkIconType(type)} />
          </span>
          {mode === "create" ? (
            targetSelector
          ) : (
            <Input
              type="text"
              label="Target"
              value={targetClusterName}
              readOnly
            />
          )}
        </div>
        {mode === "create" && addressControls}
        <ClusterLinkName name={name} />
        <Input
          id="description"
          type="text"
          label="Description"
          className={mode === "edit" ? "u-no-margin--bottom" : undefined}
          disabled={disabled}
          {...descriptionField}
        />
        {mode === "edit" && type === "bidirectional" && (
          <ClusterLinkTargetCheckbox
            unavailableReason={updateBothUnavailableReason}
            className="cluster-link-address-checkbox"
            label="Apply change in both source and target clusters"
            checked={applyDescriptionToBoth}
            disabled={
              disabled ||
              (!!updateBothUnavailableReason && !applyDescriptionToBoth)
            }
            onChange={onApplyDescriptionToBothChange}
          />
        )}
      </PanelSection>
      {children}
    </Form>
  );
};

export default ClusterLinkForm;
