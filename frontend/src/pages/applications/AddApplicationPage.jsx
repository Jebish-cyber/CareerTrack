import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import ApplicationForm from '../../components/applications/ApplicationForm';
import Card from '../../components/common/Card';
import useToast from '../../hooks/useToast';
import { createApplication } from '../../services/applicationService';
import { getErrorMessage } from '../../utils/formatters';

function AddApplicationPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [serverError, setServerError] = useState('');

  const handleSubmit = async (payload) => {
    setIsSubmitting(true);
    setServerError('');
    try {
      await createApplication(payload);
      toast.success('Application added successfully.');
      navigate('/applications');
    } catch (error) {
      const message = getErrorMessage(
        error,
        'Unable to save application. Please try again.'
      );
      setServerError(message);
      toast.error(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Link
        to="/applications"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 transition hover:text-slate-900"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to Applications
      </Link>

      <Card
        title="Add New Job Application"
        subtitle="Enter the details of the role you applied for"
      >
        <ApplicationForm
          onSubmit={handleSubmit}
          onCancel={() => navigate('/applications')}
          submitLabel="Create Application"
          isSubmitting={isSubmitting}
          serverError={serverError}
        />
      </Card>
    </div>
  );
}

export default AddApplicationPage;
