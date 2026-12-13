import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import ApplicationForm from '../../components/applications/ApplicationForm';
import Card from '../../components/common/Card';
import ErrorMessage from '../../components/common/ErrorMessage';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import useToast from '../../hooks/useToast';
import {
  getApplicationById,
  updateApplication,
} from '../../services/applicationService';
import { getErrorMessage } from '../../utils/formatters';

function EditApplicationPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();

  const [application, setApplication] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');

  useEffect(() => {
    let isMounted = true;

    getApplicationById(id)
      .then((data) => {
        if (isMounted) {
          setApplication(data?.application || null);
          setLoadError('');
        }
      })
      .catch((error) => {
        if (isMounted) {
          setLoadError(
            getErrorMessage(error, 'Unable to load application details.')
          );
        }
      })
      .finally(() => {
        if (isMounted) {
          setIsLoading(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [id]);

  const handleSubmit = async (payload) => {
    setIsSubmitting(true);
    setSubmitError('');
    try {
      await updateApplication(id, payload);
      toast.success('Application updated successfully.');
      navigate(`/applications/${id}`);
    } catch (error) {
      const message = getErrorMessage(
        error,
        'Unable to update application. Please try again.'
      );
      setSubmitError(message);
      toast.error(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Link
        to={`/applications/${id}`}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 transition hover:text-slate-900"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to Application Details
      </Link>

      {isLoading ? (
        <Card>
          <LoadingSpinner label="Loading application..." />
        </Card>
      ) : loadError || !application ? (
        <Card>
          <ErrorMessage
            message={loadError || 'Application not found.'}
          />
          <div className="mt-4">
            <Link
              to="/applications"
              className="text-sm font-medium text-blue-600 hover:underline"
            >
              Return to Applications
            </Link>
          </div>
        </Card>
      ) : (
        <Card
          title={`Edit: ${application.companyName}`}
          subtitle={application.jobTitle}
        >
          <ApplicationForm
            key={application._id}
            initialData={application}
            onSubmit={handleSubmit}
            onCancel={() => navigate(`/applications/${id}`)}
            submitLabel="Save Changes"
            isSubmitting={isSubmitting}
            serverError={submitError}
          />
        </Card>
      )}
    </div>
  );
}

export default EditApplicationPage;
