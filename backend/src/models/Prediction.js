import mongoose from "mongoose";

const predictionSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    input: {
      type: mongoose.Schema.Types.Mixed,
      required: true,
    },
    enrichedInput: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    output: {
      predicted_price_per_perch: Number,
      estimated_total_price: Number,
      prediction_unit: String,
      currency: String,
      model_name: String,
      model_file: String,
    },
    status: {
      type: String,
      enum: ["success", "failed"],
      required: true,
      index: true,
    },
    errorMessage: {
      type: String,
      default: "",
    },
    modelName: {
      type: String,
      default: "",
      index: true,
    },
    latencyMs: {
      type: Number,
      required: true,
    },
  },
  { timestamps: true },
);

predictionSchema.index({ user: 1, createdAt: -1 });
predictionSchema.index({ createdAt: -1 });

export const Prediction = mongoose.model("Prediction", predictionSchema);
