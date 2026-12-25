/* Compile-time layout check for include/orca_slicer_abi.h.
 * Build: clang -std=c11 -Wall -Wextra -Werror -Iinclude tools/test_abi_header.c -o /tmp/test_abi_header && /tmp/test_abi_header
 */
#include <stdio.h>
#include <stddef.h>
#include "orca_slicer_abi.h"

#define CHECK_SIZE(T, N) _Static_assert(sizeof(T) == (N), #T " size")
#define CHECK_OFF(T, F, O) _Static_assert(offsetof(T, F) == (O), #T "." #F " offset")

CHECK_SIZE(OrcaRuntime, 80);
CHECK_OFF(OrcaRuntime, size, 0);
CHECK_OFF(OrcaRuntime, flags, 2);
CHECK_OFF(OrcaRuntime, plate_index, 4);
CHECK_OFF(OrcaRuntime, plate_origin, 8);
CHECK_OFF(OrcaRuntime, calib_params_len, 32);
CHECK_OFF(OrcaRuntime, wipe_tower_len, 60);
CHECK_OFF(OrcaRuntime, reserved, 64);

CHECK_SIZE(OrcaObjectDesc, 44);
CHECK_OFF(OrcaObjectDesc, object_id, 4);
CHECK_OFF(OrcaObjectDesc, name_len, 8);
CHECK_OFF(OrcaObjectDesc, config_json_len, 16);
CHECK_OFF(OrcaObjectDesc, volume_count, 28);
CHECK_OFF(OrcaObjectDesc, reserved, 32);

CHECK_SIZE(OrcaLayerRange, 24);
CHECK_OFF(OrcaLayerRange, config_json_len, 16);

CHECK_SIZE(OrcaVolumeDesc, 168);
CHECK_OFF(OrcaVolumeDesc, volume_id, 4);
CHECK_OFF(OrcaVolumeDesc, volume_type, 8);
CHECK_OFF(OrcaVolumeDesc, transform, 32);
CHECK_OFF(OrcaVolumeDesc, reserved, 160);

CHECK_SIZE(OrcaInstanceDesc, 160);
CHECK_OFF(OrcaInstanceDesc, instance_id, 4);
CHECK_OFF(OrcaInstanceDesc, transform, 24);
CHECK_OFF(OrcaInstanceDesc, reserved, 152);

CHECK_SIZE(OrcaPaintBlob, 16);
CHECK_SIZE(OrcaExportOptions, 24);
CHECK_OFF(OrcaExportOptions, chunk_hint, 4);
CHECK_OFF(OrcaExportOptions, output_path_len, 8);
CHECK_OFF(OrcaExportOptions, thumbnails_len, 12);
CHECK_OFF(OrcaExportOptions, reserved, 16);

CHECK_SIZE(OrcaEventHeader, 8);
CHECK_OFF(OrcaEventHeader, length, 4);
CHECK_SIZE(OrcaStatusEvent, 24);
CHECK_OFF(OrcaStatusEvent, warning_step, 4);
CHECK_OFF(OrcaStatusEvent, text_len, 20);
CHECK_SIZE(OrcaStepEvent, 12);
CHECK_OFF(OrcaStepEvent, step_id, 4);
CHECK_OFF(OrcaStepEvent, object_index, 8);
CHECK_SIZE(OrcaWarningEvent, 20);
CHECK_OFF(OrcaWarningEvent, reserved, 16);
CHECK_SIZE(OrcaGcodeChunk, 16);
CHECK_OFF(OrcaGcodeChunk, bytes, 8);
CHECK_SIZE(OrcaLayerEvent, 40);
CHECK_OFF(OrcaLayerEvent, print_z, 8);
CHECK_OFF(OrcaLayerEvent, lslices_bytes, 32);
CHECK_SIZE(OrcaSupportLayerEvent, 32);
CHECK_OFF(OrcaSupportLayerEvent, fills_bytes, 24);
CHECK_SIZE(OrcaWipeTowerEvent, 88);
CHECK_OFF(OrcaWipeTowerEvent, depth, 16);
CHECK_OFF(OrcaWipeTowerEvent, bbx, 48);
CHECK_OFF(OrcaWipeTowerEvent, rib_offset, 80);
CHECK_SIZE(OrcaErrorEvent, 16);
CHECK_SIZE(OrcaErrorObject, 24);
CHECK_SIZE(OrcaResultHeader, 20);
CHECK_OFF(OrcaResultHeader, section_count, 8);
CHECK_OFF(OrcaResultHeader, total_bytes, 12);
CHECK_SIZE(OrcaSectionHeader, 8);
CHECK_SIZE(OrcaStatsSection, 8);
CHECK_SIZE(OrcaExportStats, 48);
CHECK_OFF(OrcaExportStats, total_wipe_tower_cost, 16);
CHECK_OFF(OrcaExportStats, filament_stats_count, 32);
CHECK_OFF(OrcaExportStats, reserved, 40);
CHECK_SIZE(OrcaMemoryStats, 32);
CHECK_OFF(OrcaMemoryStats, budget_bytes, 16);
CHECK_SIZE(OrcaWarningRecord, 16);

int main(void) {
    printf("ok: orca_slicer_abi.h layout checks passed (ABI %u, budget %llu)\n",
           ORCA_ABI_VERSION, (unsigned long long)ORCA_MEMORY_BUDGET_BYTES);
    return 0;
}
