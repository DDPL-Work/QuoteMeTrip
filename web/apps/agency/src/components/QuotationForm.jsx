import { QuotationBuilder } from './QuotationBuilder.jsx';

export function QuotationForm({
  initial,
  onSubmit,
  onSaveDraft,
  submitLabel = 'Save draft',
  travelRequest = null,
  isSubmitting = false,
}) {
  return (
    <QuotationBuilder
      initial={initial}
      travelRequest={travelRequest}
      onSubmit={onSubmit}
      onSaveDraft={onSaveDraft ?? onSubmit}
      submitLabel={submitLabel}
      isSubmitting={isSubmitting}
    />
  );
}
