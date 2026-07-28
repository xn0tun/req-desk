import { RequestDetailPage } from "../../../components/request-detail/request-detail-page";

type RequestDetailRouteProps = Readonly<{
  params: Promise<{
    requestId: string;
  }>;
}>;

export default async function RequestDetailRoute({
  params,
}: RequestDetailRouteProps) {
  const { requestId } = await params;

  return <RequestDetailPage requestId={requestId} />;
}
