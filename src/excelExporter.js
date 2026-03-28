const path = require("path");
const XLSX = require("xlsx");
const { buildTimestamp, ensureDirectory, slugify } = require("./utils");
const { formatVnd } = require("./price");

function exportListingsToExcel({ listings, query, outputPath }) {
  const outputDir = outputPath ? path.dirname(outputPath) : path.resolve(process.cwd(), "output");
  ensureDirectory(outputDir);

  const finalPath =
    outputPath ||
    path.resolve(outputDir, `${slugify(query || "marketplace-results")}-${buildTimestamp()}.xlsx`);

  const rows = listings.map((listing, index) => ({
    stt: index + 1,
    title: listing.title || "",
    price_text: listing.priceText || "",
    price_vnd: listing.priceValue ?? "",
    price_vnd_formatted:
      typeof listing.priceValue === "number" ? formatVnd(listing.priceValue) : "",
    location: listing.location || "",
    availability: listing.availability || "",
    category: listing.category || "",
    subcategory: listing.subcategory || "",
    condition: listing.condition || "",
    listed_at: listing.listedAt || "",
    listed_time: listing.listedTime || "",
    location_detail: listing.locationDetail || "",
    location_note: listing.locationNote || "",
    seller_name: listing.sellerName || "",
    description: listing.description || "",
    image_url: listing.imageUrl || "",
    detail_fetched: listing.detailFetched === false ? "false" : listing.detailFetched ? "true" : "",
    detail_error: listing.detailError || "",
    url: listing.url || "",
    raw_text: listing.rawText || "",
    detail_raw_text: listing.detailRawText || "",
  }));

  const headers = [
    "stt",
    "title",
    "price_text",
    "price_vnd",
    "price_vnd_formatted",
    "location",
    "availability",
    "category",
    "subcategory",
    "condition",
    "listed_at",
    "listed_time",
    "location_detail",
    "location_note",
    "seller_name",
    "description",
    "image_url",
    "detail_fetched",
    "detail_error",
    "url",
    "raw_text",
    "detail_raw_text",
  ];

  const worksheet = XLSX.utils.json_to_sheet(rows, { header: headers });
  worksheet["!cols"] = [
    { wch: 8 },
    { wch: 40 },
    { wch: 18 },
    { wch: 14 },
    { wch: 18 },
    { wch: 24 },
    { wch: 14 },
    { wch: 18 },
    { wch: 22 },
    { wch: 22 },
    { wch: 28 },
    { wch: 18 },
    { wch: 28 },
    { wch: 22 },
    { wch: 24 },
    { wch: 70 },
    { wch: 70 },
    { wch: 14 },
    { wch: 36 },
    { wch: 70 },
    { wch: 60 },
    { wch: 80 },
  ];
  worksheet["!autofilter"] = { ref: "A1:V1" };

  rows.forEach((row, index) => {
    const urlCellAddress = `T${index + 2}`;
    if (worksheet[urlCellAddress] && row.url) {
      worksheet[urlCellAddress].l = { Target: row.url, Tooltip: "Open Marketplace listing" };
    }

    const imageCellAddress = `Q${index + 2}`;
    if (worksheet[imageCellAddress] && row.image_url) {
      worksheet[imageCellAddress].l = { Target: row.image_url, Tooltip: "Open listing image" };
    }
  });

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "Marketplace Results");
  XLSX.writeFile(workbook, finalPath);

  return finalPath;
}

module.exports = {
  exportListingsToExcel,
};
