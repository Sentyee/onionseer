import { SelectablePill } from '@/src/core/ui/SelectablePill';

interface SelectableChipProps {
  testID?: string;
  label: string;
  selected: boolean;
  onPress: () => void;
  disabled?: boolean;
}

/** Chip seleccionable de formularios: usa la píldora común de la identidad visual. */
export function SelectableChip({
  testID,
  label,
  selected,
  onPress,
  disabled = false,
}: SelectableChipProps) {
  return (
    <SelectablePill
      testID={testID}
      label={label}
      selected={selected}
      onPress={onPress}
      disabled={disabled}
    />
  );
}
