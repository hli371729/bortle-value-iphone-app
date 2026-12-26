import SwiftUI

struct EyeCheckView: View {
    @EnvironmentObject private var model: SkyModel
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            List {
                Section {
                    ForEach(BortleClass.all) { item in
                        Button {
                            model.saveEyeCheck(item.number)
                            dismiss()
                        } label: {
                            HStack(alignment: .firstTextBaseline, spacing: 16) {
                                Text("\(item.number)")
                                    .font(.system(.title, design: .serif).weight(.semibold))
                                    .foregroundStyle(Color.accentColor)
                                VStack(alignment: .leading, spacing: 4) {
                                    Text(item.name).font(.headline)
                                    Text(item.look).font(.subheadline).foregroundStyle(.secondary)
                                }
                                Spacer(minLength: 0)
                                if model.eyeCheckHere?.classNumber == item.number {
                                    Image(systemName: "checkmark").accessibilityLabel("Saved")
                                }
                            }
                        }
                        .foregroundStyle(.primary)
                    }
                } header: {
                    Text("Pick a clear night with no Moon. Give your eyes 20 minutes away from screens, then choose the closest match.")
                        .textCase(nil)
                        .font(.subheadline)
                        .padding(.bottom, 8)
                }
            }
            .navigationTitle("What do you see?")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                }
            }
        }
    }
}
