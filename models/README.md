# On-Device Model Evaluation

## Status

No model has been approved, configured, or bundled. Offline plant identification is unavailable in this scaffold. The application must not imply otherwise.

## Evaluation gate

Before considering a model for integration, record and verify:

- Source and provenance.
- License and redistribution rights.
- Model format, runtime, and supported browser/device requirements.
- Label taxonomy, coverage, and known limitations.
- Download size, checksum, memory use, and measured inference latency.
- Data and privacy behavior, including whether inference is fully on-device.
- Attribution obligations and model update process.

Do not commit weights or labels until the project owner approves the evidence and the license permits the intended distribution. If no suitable model passes review, retain the truthful unavailable or retry behavior; do not substitute dummy labels or sample results.

## Runtime policy

Load an approved model only after user intent. Document any consent, caching, deletion, and storage behavior before enabling model downloads. Model runtime and assets must not be presented as available until they are shipped, tested, and configured.
