import { BRONSON_REFUND_COLUMNS } from "@/lib/airtable/refunds";
import { BRONSON_BASE_ID, BRONSON_TABLE_IDS } from "@/lib/airtable/tables";
import { refundRoute } from "@/lib/refund-route";

export const dynamic = "force-dynamic";

export const { GET, POST } = refundRoute({ baseId: BRONSON_BASE_ID, tableId: BRONSON_TABLE_IDS.refunds!, columns: BRONSON_REFUND_COLUMNS });
