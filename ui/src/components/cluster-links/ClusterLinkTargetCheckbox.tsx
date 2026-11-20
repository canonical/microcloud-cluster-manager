import { CheckboxInput } from "@canonical/react-components";
import type { ComponentProps, FC } from "react";

interface Props extends ComponentProps<typeof CheckboxInput> {
  unavailableReason?: string;
}

const ClusterLinkTargetCheckbox: FC<Props> = ({
  unavailableReason,
  ...checkboxProps
}) => {
  if (!unavailableReason) {
    return <CheckboxInput {...checkboxProps} />;
  }

  return (
    <div title={unavailableReason}>
      <CheckboxInput {...checkboxProps} aria-description={unavailableReason} />
    </div>
  );
};

export default ClusterLinkTargetCheckbox;
