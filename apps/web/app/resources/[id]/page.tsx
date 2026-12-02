import { PageFrame } from "@/components/layout/page-frame";
import { ResourceDetailContent } from "@/components/resources/resource-detail-content";

export default async function ResourceDetailPage(props: PageProps<"/resources/[id]">) {
  const { id } = await props.params;
  return (
    <PageFrame>
      <ResourceDetailContent resourceId={id} />
    </PageFrame>
  );
}
